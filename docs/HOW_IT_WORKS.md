# How it works

How Penumbra's lighting works, written to be explained out loud. Each section is the idea, a diagram in words, and the key formula. A section is added after each phase of `docs/LIGHTING_ROADMAP.md`. Decisions and their trade-offs are in `docs/decisions/`.

## The frame in one paragraph

1. Every `[data-depth]` element becomes a *slab*: a rounded rectangle at a height above the page.
2. A compute pass sorts slabs into 16 px screen tiles, so each pixel only looks at the slabs that can affect it.
3. A fragment pass shades every pixel:
   - **darken:** soft shadows (an analytic blurred rounded box per light and slab);
   - **lighten:** rim highlights and sheen from each material;
   - **veil:** coloured bounce light from glowing elements, if there are any.
4. The result is one premultiplied colour, drawn on a transparent canvas laid over the page. The page's own pixels are never read.

## Glow: bounce light from emissive elements (Phase 0)

**The idea.** An element with `data-material="emissive"` is a light source. Its light spreads over the page and the elements beside it, and tall elements block it. We need, for every point of the page, how much light arrives from all directions: the *fluence*.

**Diagram in words.**
```
scene texture (emission + height per 4 px cell)
   → radiance cascades: rays from probes, near rays short and dense,
     far rays long and sparse; each cascade merges the one above it
   → fluence: light arriving at each cell, averaged over all directions
   → blur (x pass, y pass): smooths cascade artifacts
   → veil: each pixel samples the fluence and lays the glow's colour over itself
```

**Radiance cascades.** Tracing many rays from every pixel is too slow. Two observations save it:
- near a probe, light changes quickly with position but slowly with direction;
- far away, the opposite holds.

So cascade *i* places probes every 2^i cells and casts 4·2^i rays, each covering only the distance interval [2^i − 1, 2^(i+1) − 1). Every cascade then costs about the same, and together they cover the whole reach. A ray that finds nothing in its interval continues with what the next cascade up saw in the same direction (bilinear between its 4 nearest probes).

**Falloff.**
```
weight(t) = (1 − t²/reach²)² × 1 / (1 + (t / t0)²),   t0 = 0.22 × reach
```
The first factor is a window that ends the glow smoothly at `reach`. The second is the inverse-square fade of a light standing a height t0 above the page: full strength close in, then 1/t². Without it, light in a flat 2D world fades only as 1/t, which left a long, muddy wash.

**Smoothing.** A cascade only has a few ray directions, and its intervals end abruptly. Both show up as faint rings and star-shaped lobes. A Gaussian blur (σ = 10 CSS px, so the same at every quality) removes them. It runs as an x pass then a y pass, because a 2D Gaussian is the product of two 1D ones: at medium, 2 × 13 taps instead of 169.

**Veil.** The canvas can only be laid *over* the page. To tint a white card orange, we lay the glow's hue over it with an opacity that grows with the light's brightness:
```
β = 1 − exp(−gain × luminance(fluence))
out = page × (1 − β) + hue × β
```
That is linear for faint light and saturates smoothly near the emitter. The hue is the fluence divided by its brightest channel, so the colour stays the emitter's own.

**The emitter itself.**
- It shows its own CSS colour: no highlights, and no veil on its face.
- It casts no shadow: its own light fills where the shadow would fall.
- Its anti-aliased edge pixels take the veil, so that one-pixel ring isn't darker either.

**How we know it looks right** (`apps/dev/e2e/glow.spec.ts`):
- hue within 10° of the emitter's along a line outward;
- brightness rising pixel by pixel up to the edge;
- the face equal to its CSS colour;
- a bloom past the edge;
- curvature (second difference) below a limit: rings would make spikes;
- text contrast inside the glow above 7:1 in both themes.

## Haze and stained glass (light effects)

**Haze** makes a light visible in the air. For each pixel, march 16 steps toward the light, asking at each step: "is a slab standing here, higher than my surface?" The glow is the light's brightness times the share of clear steps, weighted toward the near ones. Behind a tall card most steps are blocked, so a dark shaft streams away from the light. This is screen-space light scattering (GPU Gems 3, ch. 13), using slabs instead of an occluder image. Air light changes slowly, so this march runs once per 4×4 CSS px cell in its own small pass, not per pixel; each cell also stores the height it was marched for, and a pixel blends only the cells marched for its own surface, so a card's top doesn't borrow the page's haze. A second tiny pass blurs those cells (again only among cells of the same height), which removes the grain the march's random offsets leave and softens the shafts' edges. A sun lights all the air evenly, so its haze is kept faint: an even veil only greys out a dark page, and what reads as god rays is the contrast between lit air and the shafts.

**Stained glass.** A glass slab lets through `transmission × hue` of the light, per colour channel, so its shadow takes its colour. One canvas has a single alpha, though, so a colour shadow is written as two layers: a grey darken by the brightest channel, plus a colour "over" whose opacity is 1 − min(t), where t is the per-channel filter. On a white page this is exact.

Both effects are compiled out (WGSL `override` constants) on pages that don't use them.

## Realism (Phase 1)

Phase 1 made the existing light behave more like real light. Each part below is one idea with its formula.

**Several lights share the light, they don't stack darkness.** The page's colour is what it looks like with every light on. Each light supplies a share of that light, and a shadow removes only the share of the lights it blocks. A light of strength *s* (how dark its full shadow is when it's the only light) gets the weight *w = s / (1 − s)*, with *s* capped at 0.95. A point that sees fraction *v* of each light keeps

  k = 1 − Σ wᵢ·(1 − vᵢ)·(1 − Cᵢ) / (1 + Σ wᵢ)

where *C* is that light's shadow colour. One light alone gives exactly *1 − s·(1 − v)*, as before. With two equal lights, each one's shadow is filled by the other, and nothing compounds to black. Contact shadows (ambient occlusion) multiply on top, because they are about how open the surface is, not about which light reaches it. Bright highlights pass through a soft knee (`rollOff`) instead of clipping.

**Shadows have a colour.** Outdoors, shadows are lit by the blue sky, so they look cool. Each light has a `shadowColor`: its shadow darkens *toward* that colour. The light theme uses a deep navy (`#0a1226`) and the dark theme uses black. On the page this is a multiply by `mix(1, C, darkness)`, scaled by the page's own colour so that shadows stay exact on coloured backgrounds.

**Dark pages show height as lift.** A shadow on a near-black page has almost nothing to darken. A raised surface sees more open sky than the page around it, so it comes out lighter:

  lift(z) = 0.12 · (1 − e^(−z/16))

That is about 5% white at 8 px and 11% at 48 px, like the elevation overlays of dark UI systems. A shadow on the surface takes its lift away too. The dark theme turns lift on through its ambient light (`lift: 1`).

**Coloured light colours the page.** A warm lamp should warm what it reaches. The overlay can't multiply the page brighter in one channel, so coloured light is a veil of the light's hue. Its opacity is *0.22 · intensity · reach · visibility · saturation*, capped at 0.3 so text keeps its contrast. White light has saturation 0 and adds nothing; in a shadow the colour goes with the light.

**Shapes.** Slabs can be rotated (a CSS transform), have a different radius per corner, or, opted in with `data-depth-shape="alpha"`, take the shape of an icon's alpha (ADRs 0010, 0011). Shadows, highlights and haze all use the real shape.

**Glass and metal.**
- Glass has a Fresnel rim. Light entering the lit side bends through the slab, so the edge facing *away* from a light glows softly; this is the refraction hint. The thick sides darken slightly, an inner shadow, within 8 px of the outline.
- Metals reflect nearby glowing elements more strongly than matte surfaces do (`reflect`).
- `brushed` metal stretches its glint along the brushing: the Blinn–Phong half-vector's x is shrunk by the anisotropy, so the highlight lobe is wider in x.

**Quality "auto".** The engine measures each drawn frame's GPU time, from timestamp queries or, without them, the time until the queue reports the work done. It decides on the median of 12 frames:
- it steps down a resolution above 4 ms;
- it steps up only below 1 ms, because a step up costs roughly 2.5–4×;
- a level it had to leave twice is never chosen again, so it settles instead of flip-flopping.

**Cheaper, softer haze.** Air light changes slowly, so the shaft march runs once per 4×4 CSS px cell in its own pass (see "Haze and stained glass" above). Then a 5×5 blur mixes only cells marched for the same surface height, and shading reads the result with a height-aware bilinear filter. Haze cost went from +41% to +13%. A sun's even veil is kept faint, because on a dark page an even veil just reads as grey: the shafts are what show.

## Types of light (Phase 2)

Phase 2 added new kinds of light. Most of them share one GPU path; the rest are built on top of the existing kinds.

**Lights with extent: the representative point.** A real light has a size and shape: a bar, a softbox, a neon tube. Integrating over its whole area per pixel would be expensive. Instead, each pixel is lit from the *point of the light nearest to it*, and the light's `size` widens the penumbra, as for a lamp. A light's shape is stored as an oriented rectangle (`lightShapes`, two vec4s per light):
- a point lamp is 0 × 0;
- a bar or tube is a segment (centre ± `along`);
- a panel is a rectangle (± `along`, ± half width across).

`lightPoint()` clamps the pixel onto that shape. The shadow, highlights, falloff and haze then all use that point. Because the penumbra is `size × gap / (height − occluder height)`, a low element's shadow stays crisp near contact while a high one's goes soft: contact-hardening, as under a real softbox. Tile binning bounds each slab's shadow over the light points its centre and four corners see. All of this is compiled in only when some light has extent (the `SHAPED` override; unused, it cost 5%).

**The kinds built on it.**
- `overhead` and `edge`: bars fixed to the viewport, along its top or any side. Each point is lit from straight above or straight across, so shadows fall straight down the page or stretch away from a "window".
- `area`: a softbox panel in the document. Its default size is (width + depth) / 4.
- `tube`: a coloured segment (neon).
- `spot`: a point lamp with a cone. Outside the cone the page counts as in the light's shadow, so the light draws a pool. Its edge fades by a smoothstep between the cosines of the cone's outer and inner angles (`SPOT` override).
- `data-light`: an element becomes an area light over its own box, 40 px above its top, so siblings at its height cast shadows away from it. The element itself is excluded from its own light's shadows: its slab index is stored in the shape's spare float, and the visibility loop skips it.

**Sky gradient.** A room is lit more from above. The sky light's `gradient` slides its contact shadows down the screen (0.3 px per px of height). It does this through the same offset a sun's shadow uses, so it costs nothing. It also shades bevels facing down (`SKY` override).

**Time of day.** `sunAt(time)` is a helper, not engine code. Over the day the sun sweeps across the screen, left → top → right. Its height is 65° × sin(fraction of the day). Its colour follows height through a 2000 K → 5500 K-like ramp, and low suns give longer, softer, fainter shadows.

**Flicker and pulse.** `animateLight(light, t)` scales a light's strength and intensity:
- flicker: a sum of four sines at unrelated frequencies, so it never visibly repeats and needs no random state;
- pulse: a raised cosine.

A flickering lamp also sways by up to 3 px, so its shadows dance. The scene re-sends animated lights at most 30 times a second, from inside the overlay's own frame so a change draws in the frame that made it, and runs no loop otherwise. Reduced motion stills them.

**Two colours in one light.** Every loop over the lights takes them from `lightAt(i, p)`. Once a page has a light with a `colorEnd`, that is `ends.wgsl`'s, which gives a light the colour it has at p (before that, a stand-in returns the light as it is): t is the second colour's share, and the colour is √((1 − t)·a² + t·b²), a mix of light rather than of screen numbers. For a tube or a panel each end gives light by the inverse square of its distance, so t = A/(A + B) with A and B the squared distances to the two ends: pure beside an end, mixed far away. (How far along the light p is drew straight columns of colour out from a small lamp.) For a beam t is how far the light has come. Everything the light does at p follows, with no code of its own.

**Letters that glow.** A word that is a light has a mask of its letters already, for its shadow, and the mask has a chain of blurred copies. Its glow is two reads of them, one tight round each stroke and one three times as wide, which adds up where strokes are close. Further out it is the glow of a line through the middle of the word: the mask has no room for a wide blur, and the box the word stands in, level all over it, showed as a rectangle.

**Coming on.** `startUp` scales a light by a curve over its first second (`start-up.ts`). A bulb's filament heats as h = 1 − e^(−t/170 ms), and its brightness goes with h³, so nothing shows for a moment and then it comes quickly; its colour goes from ember red to its own with the brightness. A neon sign follows a table: two strikes, then on, dim at first. Two is on purpose: more than three flashes in a second can cause seizures. The scene keeps, for each place in its list, whether a light was on and since when, so only a light that is new or was out comes on. A light with `when: "view"` counts as out until an `IntersectionObserver` has seen its element.

**Coloured lights add.** A coloured light tints the ground with a veil of its hue. With several coloured lights, the veils used to stack as successive "over"s, so red, green and blue averaged to grey and greyed the page. Now their chromas add, each weighted by w = 0.22 · intensity · reach · visibility, and the veil's opacity is (1 − Π(1 − w)) × the saturation of the sum:
- one light gives exactly the old veil;
- red + green + blue sum to white and tint nothing;
- where one is blocked, the other two tint the ground their mix.

Give each light its complement as `shadowColor`, and every shadow loses only its own light's colour: the classic cyan, magenta and yellow shadows.

## Materials (Phase 3)

Phase 3 widened the range of materials. Each one is a row in the material table (`src/material.ts`), uploaded once as a uniform array of up to 16 entries. Each entry has four vec4s:
- `a`: rim, bevel, sheen, shininess;
- `b`: metal, transmission, fresnel, emission;
- `c`: anisotropy, reflect, translucency;
- `d`: subsurface, edgeGlow, velvet, iridescence.

**Rows only.** Some materials are just new numbers for the existing terms:
- `plastic`: a broad, low sheen (exponent 6). A lamp's reflection spreads over most of the top.
- `chrome`: sheen 1 at exponent 1500, a lobe about 1/√1500 rad wide, so each light shows as a small, sharp, neutral reflection under it.
- `brushed` (from 1.16): an anisotropic lobe over brushing lines.

**Extended terms (the `MATX` override).** The rest need light the old terms didn't have: how much direct light reaches the point, whatever its direction. The light loop now sums it (colour × intensity × reach × visibility over the lights with a direction). Each term is a cheap function of that sum and the surface:
- `paper` (subsurface): light scattered inside the sheet re-emerges near its edges: + direct × albedo × s·e^(−inward/7 px), where `inward` is the distance in from the outline.
- `acrylic` (edgeGlow): light trapped in a thick sheet by total internal reflection leaves through its cut edges: + direct × hue × g·e^(−inward/2.5 px). It glows all around, in the dye's colour (albedo over its largest channel; the path inside is long).
- `velvet`: looking along standing fibres where the surface turns away shows their lit sides: + direct × the colour paled toward white × v·steepness², on every side of the bevel.
- `iridescent`: a thin film's interference colours. In the loop, the specular tint becomes `0.5 + 0.5·cos(2π(1.6·sinθ + 0.15 + (0, ⅓, ⅔)))` half-mixed with white, with θ the light's angle from straight down. Under a lamp: soft rings of colour; along a rim: a rainbow.
- `translucent`: light passes through the body. `lightThrough()` (the larger of transmission and translucency) sets the shadow's opacity, so the shadow is lighter and takes the element's colour. In the loop, low light glows out of the top in the body's colour (× translucency × sinθ).

A page without these materials compiles none of it.

**Per-element knobs.** `data-roughness`, `data-metalness` and `data-transmission` override a row for one element. The slab record has no spare fields, so they ride on its material float: table index + 16 × three 6-bit codes (0 = unset), still an exact integer. `materialOf` reads the index as the low 4 bits. Under the `KNOBS` override, `withKnobs` applies the codes:
- roughness r sets the exponent by the Beckmann match (α = r², n = 2/α² − 2) and lowers the sheen;
- metalness sets `metal` and `reflect`;
- transmission sets `transmission`, and the shadow's opacity on the CPU (`opacityOf`).

**The lab strip.** `lab.html?materials=1` lays one tile per material along the bottom, all in one kraft colour, nine to a row (`?light=lamp` to click a lamp over them). Every test compares a tile with matte (or glass, or gloss) on equal terms.

## Effects (Phase 4)

Phase 4 added effects on top of the light the engine already computes. Each is behind an override, or an existing feature, or is opt-in, so a page that doesn't use it pays nothing.

**Caustics (glass pages).** A glass slab's rounded edge acts as a lens: light crossing it is focused into a band just inside its shadow. `causticAt()` runs in the light loop for each glass slab above the point. It takes two tight covers of the slab's cast shadow (σ × 0.35, since a lens focuses), shrunk by 1.5 px and 4.5 px, and their difference is a ring just inside the shadow's edge. The ring carries the glass's transmission and colour and is added like a highlight. Red glass throws a red caustic.

**Reflections on gloss.** Metal already mirrored nearby glowing elements by boosting the bounce veil on it (`reflect`). Gloss now does too, at 1.5× against metal's 1.8×. Lamps reflect on gloss as its sheen hotspot, and chrome (Phase 3) is the sharp end.

**Bloom (`BLOOM`).** Seen from above, the brightest highlight a point lamp makes on a flat top is right under the lamp. `bloomAt()` looks up the surface at the lamp's footprint (`receiverAt`), takes how much of a peak its material makes (`bloomOf`: sheen × log2(exponent / 16) over six octaves; chrome 1, gloss 0.04), and adds a Gaussian halo (σ 22 px) around that point, on the element and past its edge. Only pixels within 3σ of a lamp pay, and only on pages with a material that blooms. Emitters already bleed past their edges through the bounce veil.

**Light leaks.** No new code. Shadows are convolved boxes whose visibilities multiply, so a gap between two occluders lets through what a slit would: a line of light across their joint shadow, as wide as the projected gap and blurred by the penumbra. A regression test keeps it.

**Embossed text (`data-depth-text`).** A CSS `text-shadow` draws a glyph's lit and shaded edges crisply, with the text's own layout, at any DPR. The engine supplies the direction: the key light's shadow direction (the strongest sun, lamp or cursor), rounded to 15°, written to `--penumbra-emboss` and `--penumbra-engrave` on the root. A tiny stylesheet applies them. Engraved swaps highlight and shade. It works in the CSS fallback too.

**Hover and press (`data-depth-hover`, `data-depth-press`).** On pointer and focus events, the DOM sync asks the few lifted elements whether they match `:hover, :focus-visible` and `:active`. It eases each lift's offset toward its target in `read()` (τ 60 ms, instant under reduced motion), copying those slabs with the new z rather than re-measuring them. The overlay draws only while a lift moves.

**Parallax (`parallax` on a sun).** A sun with perspective is packed as a lamp fixed to the viewport at height H = viewport height ÷ parallax. It sits at the centre − the sun's shadow step × H, with size softness × H. At the centre its shadows match the sun's exactly; elsewhere they fan out, so shadows turn as the page scrolls. It reuses the positioned-light path, so there is no shader change.

## Presets (Phase 5)

A preset is a function from a name and the viewport size to a light list, plus a theme for the one rig that needs a dark page (neon-night). Nothing about it reaches the GPU as a new feature: the rigs are built from lights the engine already has, so each compiles exactly the overrides those lights need (studio's softbox turns on `SHAPED`, gallery's spots `SPOT`, neon-night's tubes the tube path) and nothing else.

**Placement.** Lamps are placed in fractions of the viewport (desk-lamp's bulb at 22 % across and 20 % down, studio's softbox a third of the page wide, neon-night's tubes at 8 % and 92 %, gallery's spots at 20 %, 50 % and 80 %), so a rig fits any page size. A preset is placed once, for the viewport at the time it is chosen; `setPreset` places it again.

**The rigs.**
- studio: a wide softbox up and to the left (contact-hardening shadows), a weak fill sun from the other side so shadows never go flat black, and a sky.
- desk-lamp: one warm point lamp low over the top-left corner; shadows lengthen and fan out with distance from it, and its colour warms the ground it lights.
- sunset: `sunAt(17.6)`, low in the west (on the right) and warm, with long, soft shadows, a little haze, and a violet `shadowColor`, since shadows at dusk take the sky's colour; a sky gradient brighter from above.
- neon-night: the dark theme, with a magenta tube down the left edge and a cyan one down the right. Each side of the page takes its tube's colour, shadows fall away from both, and a little haze makes the tubes' light visible.
- overcast: sky only, broad and bright; shadows only where things touch.
- gallery: three warm spots from above over a dim room; pools of light, the rest in shadow.

**Theme.** A preset's theme (or light, if it names none) applies only while the app hasn't chosen one: `createScene({ preset, theme })` and `setTheme` win. Showcase pages read `scene.theme` to pick their own colours.

## Real pages and weak devices (Phase 6)

**Clipping.** Browsers hide what an `overflow` ancestor cuts off, but the engine reads each lit element's whole box, so before Phase 6 content scrolled out of a scroll box, or hanging out of an `overflow: hidden` card, still cast a shadow onto the page. At scan time the DOM sync now walks each lit element's ancestors once and keeps those whose overflow isn't `visible` on either axis. It skips the body, whose overflow belongs to the viewport, and stops at a `position: fixed` ancestor, which escapes them. At read time the element's rect is intersected with each clipper's padding box (`getBoundingClientRect` plus `clientLeft/Top`, `clientWidth/Height`, so borders and scrollbars are excluded), measured once per read and shared by all the elements inside it. What remains becomes the slab; nothing left means no slab. A rotated or alpha-shaped element that is only partly hidden keeps its whole shape, since its shape can't be cut to a box; the shader leaves it out wherever the pixel isn't on the lit box that clips it (Phase 102).

**Scroll boxes.** Slabs are in document space, so a page scroll changes only a uniform. A scroll box's scroll moves its content in the document, though, and scroll events don't bubble: the renderers now listen with `capture: true` on the document, which sees every scroll in the page. A scroll whose target isn't the document re-reads only the entries that sit inside a scrolling clipper, just as a page scroll re-reads only sticky ones.

**Graceful degradation.** Quality "auto" (1.17) chose a resolution from the median GPU time of 12 drawn frames. It now has five steps: high, medium, low, low without bounce light, and low without bounce or haze. The same rules move it between all of them (down above 4 ms, up below 1 ms, a step left twice is off limits). Bounce is skipped where it runs (`bounceActive`). Haze is removed by selecting the pipeline variant compiled with `HAZE = 0`, so its passes and its code in the shading shader drop out. If the lowest step is still over budget, the controller sets a draw interval N = ⌈median ÷ 4 ms⌉ (≤ 8). The renderer then draws every Nth animation frame and keeps the change pending in between, so the engine's GPU share per displayed frame stays near 4 ms and the page's own frames, scrolling and animations aren't starved. The interval only grows, so it can't oscillate.

**Measuring capacity.** The bench page's `effects=1` scene cycles its cards through every material under lights fixed to the viewport, so caustics, bloom and the extended material terms run on every scrolled frame. `run.ts --capacity` doubles the element count from 50 while a test holds, then bisects the last gap to 10 %. One test is "holds 60 fps" (≥ 57 fps, no dropped frames, GPU p50 ≤ 16.7 ms); the other is "engine CPU p50 ≤ 1 ms". The second is the one a software renderer measures faithfully: the main thread does the same work whatever the GPU is.


## Every mode alike (Phase 7)

**Worker parity.** In worker mode the GPU work runs on an `OffscreenCanvas` in a worker, and only the main thread can read the DOM. Alpha shapes (`data-depth-shape="alpha"`) are still rasterised there, by the same mask registry the main-thread renderer uses, and each frame message carries the shapes finished since the last frame. Their mip levels are 2D `OffscreenCanvas`es, which can't be transferred, so they go over as `ImageBitmap`s (`transferToImageBitmap()`, no copy); the worker uploads them with `copyExternalImageToTexture`, as it would a canvas. Each slab update also carries the page colour, which caps shadows on dark pages.

**Pacing in the worker.** Quality "auto" at its floor sets a draw interval N (Phase 6). The worker computes it, and now reports it with its stats; the main thread then posts a frame only every Nth animation frame while something changed. A skipped frame doesn't read layout either: the change stays pending in the DOM sync until the frame that posts. Posting every frame had kept a shared software GPU busy enough to slow the page itself from ~16 fps to ~4.

**The CSS fallback follows lamps.** A sun's shadow is the same for every element at a given depth, so the fallback writes one rule per depth. A lamp's isn't: an element left of the lamp casts left. Each lit element therefore gets its own custom property, `--penumbra-lamp`, listed first in the zero-specificity `box-shadow` rule while a lamp is on. Its value comes from the engine's own point-light shadow (`pointShadow`): by similar triangles the shadow is the element scaled by s = (h − z₀) / (h − z) about the lamp's footprint. In CSS terms that is an offset (the centre's shift), a spread (the smaller side's growth, since CSS spread is even on all sides) and a blur of 2σ. It fades with the lamp's falloff, and a spotlight's cone, where the shadow lands. Area and tube lights cast from their nearest point. Boxes are measured on scans, resizes and when a lamp first appears, never per frame, so a cursor light costs one string per element per frame and no layout read. The fallback is now its own 2.7 KB chunk, loaded only when WebGPU isn't there.

**Label contrast.** The overlay lightens text as much as the surface under it, so a glow across a whole top lowers the contrast of every label on it. Screening by L turns ink T and surface S into L + T(1 − L) and L + S(1 − L). For text at 7:1 to keep WCAG AA's 4.5:1, L may be at most about 0.18. Dark ink on white and light ink on a dark top work out alike. Measured on `/contrast.html`, only translucent's glow (light through the body from a low lamp) went past that: 2.8:1 and 3.1:1. It is now summed over all lights and capped at 0.15, leaving room for the lamp's own diffuse light and sheen.

**Incremental rescans.** A rescan re-reads every lit element's computed style: radii, position and overflow up its ancestors, colour, transform. That cost about 10 ms at 1,200 elements, every time one of them changed. The mutation observer now records which subtrees a change touched (an attribute's target, the added nodes). A rescan still lists lit elements with `querySelectorAll`, which reads no styles. It reuses the cached entry of every element outside those subtrees, so one change reads 11 styles instead of 2,431. An ancestor whose class or style changed is itself a touched subtree, so everything that decides an entry is covered. CSS changes (stylesheets, `refresh()`) still rescan everything.

## Light from glowing elements, and the fallback's bars (Phase 8)

**Edges facing a glow.** The bounce veil tints everything near a glowing element evenly, but a light also lights the faces turned toward it more than the rest. The direction a glow comes from is where the fluence (the cascades' light per pixel) grows fastest: its gradient, by central differences 6 px apart. Which way an edge faces is the outward normal of the slab's outline, the gradient of its signed distance, as for bevels. Within 10.5 px of an outline the edge takes the glow in proportion to n̂·ℓ̂ (2D), fading inward over 3 px, as bright as the veil there and in the glow's hue. The 3 px band stands in for the edge's rounding: lit only on matte's 1.5 px bevel, the effect couldn't be seen. It costs 4 texture samples on pixels near outlines while bounce light is on, and nothing otherwise.

**Bars in the fallback.** Overhead and window-edge bars are fixed to the viewport, so the fallback finds each bar where the engine does (`edgeBar`), lights every element from the bar's nearest point (`lightPoint`), converts to document px and reuses the point-shadow maths of 7.2. Because the bar moves with the viewport, the shadows are repainted on scroll, as for the cursor; no layout is read. Each lamp's darkness now fades with its reach measured at the element. The part of a shadow you see is the part touching its caster, and for a high element under a low bar the shadow's centre can lie past the light's reach.

## Readable text, then lighting for any mood (Phase 9)

**Text-aware glow.** Each element with text records its ink and surface colours; from them `glowCap` finds the most light that can be added over it before the ink falls below 4.5:1, and the shader holds that element's broad glow (and the bounce veil) to it. Small sharp glints (chrome, knobs) are exempt: they don't sit behind whole lines of text.

**Night.** `night` turns the overlay from "lights cast shadows on a lit page" into "the page is lit only by its lights". Each positioned light contributes a pool falling off as (1 + d²/h²)^−3/2 (inverse square × the cosine of incidence), directional lights light evenly, sky lights fill in their colour; the sum goes through an exposure curve 1 − e^(−2E) from a floor of 0.03, and multiplies the page. A light's shadow is in that sum already (its pool × its visibility), so the day-time shadow is not multiplied on top: a shadow is the room with that one light off, never darker. Between day and night the two are blended, k = (1 − n)·k_day + n·R. Emitters are exempt. On a dark page there is nothing to dim, so the lights (not the fill) are also added on top through the same curve, up to 0.25. `glare` adds a point-spread halo where a light hangs, `warmth` reddens a light as it fades (each channel × (1, 0.6, 0.25)^(w·(1−e))).

**Grounded shadows.** With `grounded` an element is a solid block: every layer between the receiver and its top casts the shadow a plate at that gap would, and the shadow is their union. Per pixel a golden-section search (7 steps) finds the layer whose unblurred shape is nearest, and that layer's blurred shadow is used: sharp at the base, softer toward the tip.

**Sky-coloured shade.** Under a coloured sky light, every light without its own `shadowColor` takes the sky's chroma (above its weakest channel, × 0.8) as its shadow colour: warm light, cool shade.

**Patterns.** A light's `pattern` is a sheet `distance` px above the page. Each pixel looks along its ray to the light (a sun: q = p − step·(D − z); a lamp: q = p + (L − p)·(D − z)/(H − z)) and reads a procedural pattern there (bands for window bars and blinds, value noise for leaves, crossed sine fields for water, the distance to an outline for holes of your own), blurred by the penumbra the sheet would cast. The pattern's transmission scales the light's visibility, so every existing rule (shadow colour, other lights filling it, night pools) applies.

**Temperature.** `temperature` in kelvin is turned into a colour on the CPU by Tanner Helland's black-body fit; nothing downstream knows.

**Shader code on demand.** Patterns, grounded shadows, glass caustics and bloom keep their code in their own WGSL files, loaded with `import()` the first time a page needs them; until then a one-line stub stands in (WGSL needs every called function defined, even behind a false override). When one arrives the shading module and pipelines are rebuilt. The core stays under 30 KB while effects keep being added.

## Room to grow, then the scenarios' last asks (Phase 10)

**More shader code on demand.** Haze's march and read-back, glare, material knobs, glass edges and the rims that catch a glow joined Phase 9's lazy chunks (core 29.93 → 28.72 KB). A stub must keep naming any binding only its file's functions use: pipelines use "auto" layouts, which keep only the bindings the shader uses, and the bind group always has every one.

**Follow-spots.** A spotlight with `target: "cursor"` is re-aimed by the scene at the pointer in document px on every pointer move and scroll; the GPU just sees a spotlight. Its pool stretches as the aim moves away from under the lamp, because the cone meets the page at a slant.

**Dust.** Where shading reads the haze back, the air light is multiplied by 1 + 14 × dust × a mote field. The field is a 44 px grid in document space with a mote in 55% of cells, each a soft Gaussian dot wandering on its own two slow sines, the whole field falling 3 px/s and twinkling; a pixel checks its 3×3 cells. Because it scales the air light, motes only show in beams.

**Night vision.** Where the night room's brightness is low, the shadow multiplier k is pulled toward the one that turns the page's colour P into its own luminance in a faint blue: luma(P·k) × (0.87, 1, 1.33) / P, by up to 0.45 × night. Rods see no colour and favour blue-green (the Purkinje shift); lamp pools, bright enough for the cones, are untouched.

**Bounce from lit surfaces.** At night each lamp's pool (radius R0: its height, or a spotlight's cone where it lands) adds 0.07 × P / (1 + (d/R)²), R = 2.5 R0, to the lamps' light before the exposure curve: the smooth result of light bouncing off the lit floor around the room, in the page's colour × the lamp's. In the pool it is lost under the direct light; around it, it lifts the dark.


## A richer fallback, text under glass, and the AI layer (Phase 11)

**Lit edges without WebGPU.** The CSS fallback adds, after each element's shadows, one inset `box-shadow` per light: white, offset 1.5 px along the light's shadow direction with a 2 px blur. An inset shadow shows on the side opposite its offset, so the edge facing the light catches it, as the WebGPU renderer's rim light does. Its alpha is 0.6 × the light's strength (× its reach, for lamps), and none when the light is overhead (its direction is under 0.05 long). It adds no elements and no frames.

**Text under tinted glass.** Glass and frosted panels with a tint were measured in both themes, each label lit against the same page bare. The engine never took a label from AA to below it (worst, dark frosted amber, 5.23 → 4.54): the per-element glow cap from Phase 9 holds on tinted surfaces too. Labels on light-theme red, blue, teal and purple glass are under AA from their CSS colours alone, so that stays the page's call, and the skill says so.

**`llms.txt`.** One reference, two readers: `scripts/llms-text.ts` turns `docs/api.md` into plain text (the picture column and image asides dropped, links made absolute, headings one level down under an llmstxt.org title and summary). A unit test regenerates it and compares, so an edit to the reference without rerunning `pnpm --filter penumbra-light llms` fails.

**A skill that adds depth by role.** `packages/skill/penumbra-depth` gives an AI the decisions a designer makes: how high each role sits (relative to its lit ancestor, three or four levels a screen), what it is made of, which controls rise and sink, and to start with no lights. Its examples are HTML fragments with their own `createScene` call; the dev page runs them as written, replacing only the import, and a unit test checks that every material, attribute and light type the skill names exists.

## Light from behind, from media, and over time (Phase 12)

**Light from behind.** `data-backlight` reuses the element light: an area light over the element's box, but hung at half its height and shrunk by its corner radius, with a short reach (60 px plus a quarter of its size, plus the radius). Falloff is measured from the panel's nearest point, so the shrunk panel plus the radius gives a halo that follows the rounded outline. A rule in the shader makes it work: a positioned light below a surface's height doesn't reach that surface at all, so the element's own top stays unlit while the page around it glows.

**Media as light.** A `<video>`, `<img>` or `<canvas>` with a bare `data-light` is drawn into an 8 × 8 canvas and averaged (weighted by alpha) for its light's colour. A lazy watcher re-samples live ones four times a second and marks the scene dirty only when a channel moves by more than 1/64, so a playing video re-packs the lights a few times a second at most and a still page does nothing.

**Letters that cast shadows.** `data-depth-shape="text"` sends the element through the alpha-shape path with a new source: its text drawn again, character by character, with its computed font at the box a Range gives each character (baseline = the box's bottom less the font's descent). Wrapping, alignment and letter-spacing come from the browser's own layout; the engine still never reads the page's pixels.

**Easing.** With a duration, `setLights` and `setNight` hand their change to the scene's frame loop, which sends a blend each frame: smoothstep in time, lights paired by position, same-type pairs mixing every number and colour, others cross-fading by strength and intensity. Nothing changes on the GPU.

**Night in the fallback.** One rule for a fixed `html::after` layer in a deep blue-black, as opaque as the night less the sky's and moonlight's fill, masked by "the whole layer minus the union of the pools" (`mask-composite: subtract` over `add`), each pool a radial gradient around a lamp in viewport px; the sheet is rewritten as the page scrolls.

## Room again, a glossy floor, and previews (Phase 13)

**Room.** Three pieces of code only some pages use now load the first time a page needs them: the mask registry (alpha and letter shapes; dom-sync imports it when an element first wants a mask), embossed text's DOM side (the scene imports it once the page has a `[data-depth-text]`), and night's shading (`night.wgsl`, a shader extra with a stub, selected when night goes above 0; every use was already behind `u.night > 0`).

**A glossy floor.** With `floor: { gloss }`, the last step of shading a pixel loops over its tile's slabs once more. For each slab higher than the surface seen there, by a gap g, it asks whether the point whose mirror image lands on this pixel, q = p − (0, 0.75 g), is inside the slab, with an edge as soft as 1 + 0.35 g px. If so it lays the slab's own colour over the pixel at gloss × 0.45 × cover × opacity / (1 + g / 64): nearer things reflect sharper and stronger. It goes over the overlay's shadows, since a reflection is light from the element, not from the lamp. Tile binning widens each slab's box by its reflection's reach while the page is glossy.

**Easing in React.** `<DepthProvider transition={ms}>` passes the duration to `setLights` and `setNight` when its props change, but never on a scene's first render.

**Previews for assistants.** `packages/mcp` is an MCP server. Its `preview_depth` tool loads a page in Chromium, gives it heights by role if it has none, screenshots it, imports penumbra-light into it (answering `/__penumbra__/` requests on the page's own origin from the built bundle), and screenshots it again. Three more work on text, without a browser: `annotate_depth` adds `data-depth` to HTML by role (a small parser keeps each start tag's place in the source, so attributes are spliced in and the rest comes back unchanged, and heights are made relative to the nearest lit ancestor), `lint_depth` checks depth markup against a list of rules with ids (off the 0–64 ladder, nested heights written as absolute, too many lights or backlights, text casting a box), and `scene_options` turns a mood (time, indoors or out, dark, gloss, lamps) into `createScene` options from `sunAt`, `night`, `floor` and lights.

## Binning once, lamps on gloss, and recipes (Phase 14)

**Binning once.** Each frame a compute entry (`box_main`, one thread per slab) writes the box an element can affect (its own box widened by its shadow's reach from every light, and by its reflection on a glossy page) into a storage buffer. Binning (`bin_main`, one workgroup per tile) then only tests those boxes against its tile, instead of walking every light for every element in every tile.

**Lamps on a glossy page.** A lamp h px over a polished surface has a mirror image h px under it; seen from the front and a little above, that image shows 0.75 h below where the lamp hangs. The shader adds it as a Gaussian patch in the lamp's colour, σ = max(size/2, 6) + 0.35 h, as strong as gloss × 0.35 × intensity, after the elements' reflections. A text- or alpha-shaped element's reflection reads its shape mask, blurred as much as its edge would be.

**Gloss in the fallback.** The CSS renderer adds `--penumbra-reflection` first in each element's box-shadow list: its background colour, dropped 0.75 × its height and blurred with it, as faint as on the GPU.

**Recipes.** `docs/recipes.md` composes five moods from plain options and attributes on one page (`apps/dev/recipes.html`).

## Every framework, assistants that lint, and one shadow at night (Phase 15)

**Bindings.** Each framework entry is a thin layer over `createScene`: the custom element maps attributes to setters and destroys its scene on disconnect; the Vue provider watches props by value and eases lights and night; the Svelte actions compare options by value in `update`. They share the scene chunk, so none adds to the core.

**Assistant tools.** `packages/mcp` tokenises HTML text, matches simple selectors against the height ladder and inserts attributes into the original text; the lint rules are a list of ids, severities and checks; `scene_options` builds lights from `sunAt` and a described mood.

**Fallbacks.** The overlay tells the scene when the GPU device is lost (not destroyed by us); the scene then loads the CSS renderer and re-applies its settings.

**One shadow at night.** With night n, the room is (1 − n) + n·R, where R adds each light's colour × its visibility. A blocked light is already missing from R, so the day shadow k_day must not multiply it again: k = room − (1 − n)(1 − k_day). At n = 1 a shadow is the room with that light off.

## Pools by day, a mirror that needs light, and long lights in CSS (Phase 16)

**A lamp's pool by day.** The overlay can't brighten a near-white page, so the page's colour is the brightest it gets, under the lamp. Away from the pool (or in the lamp's shadow) the lamp's share is missing: dim = 1 − 0.07 · i_max · Σ i·(1 − E·v) / Σ i, with i a lamp's intensity (≤ 1), E its pool (its reach window (1 − d²/R²)² when it has a radius, else 1/(1 + d²/h²)^{3/2}) and v how much of it reaches the point. The warm tint follows E too. The cursor fades in and out over 300 ms so the page doesn't jump.

**The glass rim at night.** A Fresnel rim is the bright surroundings mirrored at a grazing angle. At night it keeps (1 − n) of itself plus n·(1 − e^{−2E}), E the lamps' light reaching the point: gone in the dark, kept in a pool.

**Long lights in CSS.** On the GPU each pixel is lit from the nearest point of the tube or panel, a per-axis clamp, so the shadow is the element's extent mapped per axis: x ↦ x over the shape, ±(H + (|x| − H)·s) past its edge. Because f(x) − x never decreases, that is the box translated over a rectangle of offsets; CSS draws it as a spread for the short side and a few translated box-shadows for the long side.

## Pools without WebGPU, light only where it lands, and tiled light culling (Phase 17)

**Pools in the fallback.** The CSS renderer draws the GPU's day pool as one fixed grey layer, POOL_SHARE · i_max · (1 − night) opaque, with each positioned light's pool cut out of it at alpha (i / Σ i)·E: the full layer minus the union of the pools (`mask-composite: subtract` over `add`). E is the reach window (1 − d²/R²)² with a radius, else the inverse-square law 1 / (1 + d²/h²)^{3/2}, written as gradient stops.

**Caustics in the beam.** Glass focuses only light that reaches it. A spotlight's cone and a gobo are directions from the lamp, so one factor at the receiver, `beam`, gates the light's visibility and the caustic ring together.

**Tiled light culling.** Binning stores, above each tile's slab count, one bit per light its pixels need; shading walks the set bits (`firstTrailingBit`, then clear it), one loop trip per light. An element light whose reach (its panel's box widened by its radius) misses a tile is left out of it. In software the loop's trips were the cost: SwiftShader runs a loop body masked off for every trip, so skipping inside the loop saved nothing, and 7 backlights cost 37 % until the trips themselves went (3 % after).

## Light on dark pages by day, and a cursor that rests at night (Phase 18)

**Dark pages by day.** A light can show by darkening what it doesn't reach, which reads on a light page and not on a near-black one. So on dark pages the lamps' light is also added to the page where it lands: DAY_ADD · (1 − e^{−2E}), E = Σ colour × min(i, 1) × pool × visibility, DAY_ADD = 0.08, a third of what night adds, faded in by the page's darkness and out by night. Raised tops are left out: light added under a label lowers its contrast, and tops already get the sky's lift.

**A resting cursor.** At night a page lit only by the pointer would be black until it moves, and touch screens never hover. Until a pointer arrives, the cursor sits at the viewport's centre with strength × night (by day: nothing), and a follow-spot aims there.

## Dark pages without WebGPU, and a sun that sets (Phase 19)

**The fallback on dark pages.** The pool layer (one fixed `html::before`) shares its geometry between two paints: on a light page, grey alpha that dims the page away from the lights; on a dark page, each light's colour at 0.08 × (1 − e^{−2·i·E}), screened over the page, with the raised elements on it cut out of the mask so labels keep their contrast.

**The default sun at night.** At night a directional light is moonlight at its own intensity. The theme's default sun now sets with night (× (1 − night)), so `night` alone dims a page that uses the default lights; a sun passed in `lights` stays as given.

## Phones, coloured light without WebGPU, and lazy lifts (Phase 20)

**Two viewports.** On a phone, a page wider than the screen widens the layout viewport (`innerWidth`), and fixed elements such as the overlay cover all of it; the visual viewport is what is actually on screen. Lights and pointer events live in layout-viewport px, so the overlay's mapping is right, but anything meant to be "in the middle of the screen" must use the visual viewport: the resting cursor sits at `visualViewport.offsetLeft + width / 2` and follows pans and pinches.

**The fallback's tint.** The GPU's coloured light is an "over" veil in the lamp's chroma, β = TINT_GAIN · intensity · E · saturation, capped. The fallback draws the same veil: each lamp's pool (the same gradients as the day pool, `poolShapes`) with every stop's alpha set to β there, on a fixed element of its own (html's two pseudo-elements already hold the night and pool layers).

**Code that loads with its first use.** Hover and press lifts (`lift.ts`) join the shader extras, shapes, embossed text and the worker: a scan that finds the first `data-depth-hover` or `data-depth-press` element imports the chunk, which then adds its pointer and focus listeners.

## Touch, a coloured sun without WebGPU, and room (Phase 21)

**A finger is not a pointer.** On a touch screen, the browser hands a drag to scrolling at the first pan and cancels the finger's pointer (`pointercancel`): no more `pointermove`s. Touch events keep firing while the page scrolls, so the scene also listens to them (passive, so they never hold up scrolling) and takes `touches[0]`, whose `clientX`/`clientY` are the same layout-viewport px as a pointer's. When the last finger lifts at night, the cursor glides back to the resting point over 300 ms (smoothstep in position, and its strength eases to the resting `night`), then rests from there: no light going out under the finger and popping back on in the middle. A follow-spot keeps its aim, as for a pointer that leaves.

**A coloured sun in CSS.** The GPU's veil for a directional light has E = 1 everywhere it isn't shadowed, so the fallback paints it as one flat gradient in the sun's chroma, β = min(0.22 · intensity · saturation, 0.3) × (1 − night), under the lamps' pools on the same tint element.

**What a core module keeps.** A bundler splits by module, not by export: if the core imports `light.ts`, every export of it that any chunk uses is in the core chunk, including functions only the lazily loaded fallback calls. Moving those (`lightPoint`, `pointShadow`) into `shadow.ts`, which only the fallback imports, took 0.28 KB out of the core.


## Smoother fades, neutral shadows without WebGPU, and tests on a held clock (Phase 22)

**A change and its frame.** `requestAnimationFrame` callbacks registered during a frame run in the next one. The scene's frame loop used to run in a callback of its own and change the lights there, which asked the overlay for a frame: the next animation frame drew it, and by then the loop had already run again and found the request taken. So the canvas drew every other frame, fades included. Now the overlay runs the loop's step at the start of its own frame (`setBeforeFrame`) and asks for the next frame while a step is set: the change draws in the frame that made it. Animation alone (dust, flicker) is then sent by time, at most every 1000/30 − 4 ms, so it costs 30 frames a second on any screen; fades go every frame.

**Neutral shadows under a CSS veil.** On the GPU the hue veil goes with the light, so a lamp's shadow keeps the page's own colour. The fallback's veil is one element over the page, so its mask cuts the shadows out: the full layer minus each raised element's box-shadow box (the cast's centre, the caster grown by the spread), plus the casters' own boxes (their faces are lit). A box-shadow's blur radius B is a Gaussian of σ = B / 2, so each cut is an SVG rectangle through `feGaussianBlur` with that σ: the tint fades back in exactly as the shadow fades out. CSS masks composite from the bottom layer up, each layer onto the result below it, which is why the list reads kept boxes, full layer, cuts.

**Testing animated pages.** In software one frame of an animated page takes about a second, and the page never stops drawing, so a screenshot waits for the GPU. Playwright can hold the page's clock (fake timers: `setTimeout`, `performance.now`, `requestAnimationFrame`); held, the page draws only when the test moves time on. Jumping time fires the frame that was due when the jump started, with that old timestamp, so the tests jump to just before the target and run the last 32 ms normally.

## Rounded holes, neutral long shadows without WebGPU, previews on a held clock, and framework recipes (Phase 23)

**A hole the shape of the card.** The fallback's layers over the page (the dark page's added lamplight, the coloured light's veil) leave holes where the page must not change: over a raised card's top, or in a coloured light's shadow. A CSS mask layer is either a gradient (always a square box) or an image, so a rounded hole is an SVG image: `<rect rx=r>` at the element's own `border-radius`, through `feGaussianBlur` when the hole is soft. A box-shadow's corners grow with its spread (radius r + s), so a shadow's hole uses that radius too. In words: mask = full layer − Σ rounded holes (+ the casters' tops, added back).

**Where a shadow lies, for each kind of light.** The cut has to land on the box-shadow the fallback actually draws:
- a lamp, spot or cursor: the element scaled about the lamp's footprint, as one box-shadow (offset = the cast's centre − the element's, spread = the smaller side's growth);
- a sun: the element moved by `shadowStep × height`, blur σ = height × softness;
- a tube, panel or bar: the element translated over a rectangle of offsets (the per-axis clamp, Phase 16), drawn as a few box-shadows along its longer side; the cut is their bounding box.
A coloured sun's cuts are in viewport px under a fixed layer, so a coloured sun now makes the renderer follow scroll, as lamps do.

**A preview that doesn't wait on the GPU.** The MCP server's `render_preview` installs Playwright's fake clock before the page loads (time still flows), pauses it once the scene is ready, jumps it by `settle` ms less 32, then runs the last 32 ms: only two frames are drawn, stamped with the right time. An animated page (dust, flicker) asks for a frame every 33 ms, and in software each takes about a second; on the held clock it costs what a still page does.

**Attributes or properties.** A custom element's options can arrive as attributes (strings in the markup) or properties (any JS value on the object). `<penumbra-scene>` reads its options from attributes and its lights from a property. Angular and Solid set props on custom elements as properties unless told otherwise, so their recipes say `[attr.night]` / `attr:night`; Lit's `.lights` is the property form.

## Stained glass and tiled long shadows without WebGPU, and the fallback's own timing (Phase 24)

**A box-shadow that multiplies.** On the GPU, glass with transmission t and hue f (its colour over its brightest channel) blocks b = 1 − t·f of the light, per channel; the page under its shadow is multiplied by 1 − s·b (s: coverage × the light's strength). Red glass blocks little red and most green and blue, so its shadow is red. A CSS box-shadow can't multiply: it mixes the page P toward its colour C by its alpha a, P·(1 − a) + C·a. Pick a = s·max(b) and, per channel, C = P·(1 − w) + S·w with w = b / max(b) (S the light's shadow colour, black by default), and the mix becomes P·(1 − s·b) + S·s·b: the GPU's multiply, for the page's own colour. Clear glass has w = 1 everywhere and C = S: the plain shadow.

**Tiles, not a stack.** A tube's shadow is the element's box swept along a line (Phase 16). The fallback drew it as a stack of overlapping box-shadows, each with a share of the darkness, 1 − (1 − α)^(1/m) for m overlapping. That's even only where m layers overlap; near the far end fewer do, so the shadow faded and banded. No spacing fixes that: the only even layout is copies end to end. So the sweep is tiled from the far end back, each copy at the full α:

    far end ← [copy][copy][copy] ← element

Neighbours overlap by α·σ, so their blurred edges add up to about α at the seam (each gives α·Φ(α/2) there, and 1 − (1 − α·Φ(α/2))² ≈ α). The last copy would overlap its neighbour and show as a band twice as dark, so it keeps the step and slides under the element, where CSS never paints a box-shadow. That trick needs the shadow to run straight away from the element with no spread; off a panel's corner it would show beside the element, so corner cases keep the stack.

**Measure the fallback too.** The CSS renderer times each repaint (`stats().lastFrame.cpuMs`). On scroll with a lamp it took 1.1 ms, half of it a forced layout: reading `clientWidth` after rewriting a stylesheet makes the browser recompute style and layout on the spot, then again when it draws the frame. Read layout first, write after, and the same work costs 0.5 ms.

**One rule for every framework.** The MCP server's `instructions` and the skill now say how to wire the scene in: bindings for React, Vue and Svelte, `<penumbra-scene>` elsewhere, options as attributes and `lights` as a property, written the way each framework wants.

## Lighting that holds while scrolling, and a fallback that doesn't restyle on scroll (Phase 25)

**Two things can't arrive a frame apart if only one moves.** A phone scrolls the page on its own thread, ahead of the page's frames. Phase 21 put the canvas in the document, so between frames it scrolls with the page, and moved it to the new scroll offset with each new image. But the move is a style change and the image is a WebGPU frame: if the browser shows one a frame before the other, the lighting is one frame's scroll off its elements for as long as the scroll lasts, and snaps back when it stops (the owner saw exactly that on an iPhone). So on a touch screen the canvas now stays where it is while the viewport is inside it:

    canvas  ┌──────────────┐  96 px past the viewport on each side
    view       ┌────────┐     moves the canvas only within 48 px of its edge
               └────────┘
            └──────────────┘

What it draws at document positions stays on its elements however late the image is. It moves once every ~144 px of scrolling, with the most room left on the side the page is scrolling towards. It also keeps the tallest viewport seen, so Safari's toolbar collapsing doesn't resize (and clear) it mid-scroll.

**The fallback had the same bug, and a bigger cost.** Its night, pool and tint layers were fixed to the viewport, with pools drawn at document positions, so they slid too. They also changed on every scroll frame, which restyled the page and repainted their masks each frame: 29 style recalcs in 30 frames, measured with Chromium's own counters, not just our JS. Now they're elements in a document-sized box (shared with the canvas), placed 320 px larger than the viewport, and left alone while the viewport is inside them: their rules don't change, so scrolling restyles nothing. A light fixed to the viewport (the cursor, a bar) still made them follow every frame until Phase 26, below.

**One formula for what a shadow blocks.** `shadowOpacity(material, transmission)`: an emitter blocks nothing, otherwise 1 − max(transmission, translucency). The GPU's slabs and the fallback both use it, so `data-transmission` on a card gives the same shadow on both.

**Tiles step where the light fades.** Phase 24's tiled copies each have one darkness. Past a tube's end the light's reach falls off along the shadow, so the copies stepped where the GPU's shadow fades. For a short sweep with a steep falloff the fallback uses overlapping layers one blur apart instead: each a small step, together a fade.

## A cursor light that costs nothing to scroll, and frames the GPU skips (Phase 26)

**A mask under a mask multiplies.** Without WebGPU, night is a dark layer with holes where lamps shine: one mask, the whole layer minus the union of the pools. A lamp's hole must move with the page and the cursor's must stay under the pointer, so with both in one mask, something had to be rewritten on every scrolled frame. Two dark layers don't work: each is dark in the other's hole. A child inside the layer does:

    layer (scrolls with the page)   mask: 1 − D     D = the page's pools
      └ child (fixed on screen)     mask: 1 − F     F = the cursor's pool, painted dark
    what is left of the darkness:   (1 − D) · (1 − F)

The union of two pools drawn over each other is D + F − D·F, and 1 minus that is the same product. So splitting them changes no pixel, and neither rule changes when the page scrolls: the browser moves one part and holds the other. Rewrites of the layers in 30 scrolled frames: 29 before, 0 after.

What can't be saved is the shadows near the cursor. The light really does move over the page as it scrolls, so they really do turn.

**Don't redraw what hasn't changed.** On a touch screen the WebGPU canvas stays still while the page scrolls inside it, and its image is drawn at document positions. If every light and element is placed in the document, the next frame would be the same image. `followsView` checks for the exceptions (a cursor or bar light, a fixed element, bounce light, whose grid covers the screen); without one, the frame is skipped. An ordinary page went from 59 drawn frames in 60 to 6.

**A fade needs someone to step it.** The cursor's light fades in when the pointer arrives. The WebGPU path steps fades in its frame loop; the fallback has none and shows the end at once. A pointer that moved while the fallback was still loading started a fade that neither would ever step, so the light never came on. The scene now finishes any fade under way when the fallback takes over.

## A canvas that stays ahead of the scroll, and moves in lighting terms (Phase 28)

**Lead by time, not by distance.** What a frame draws reaches the screen L frames later (L is 1 to 3), and by then the page has scrolled L · v px further, v the scroll's speed in px a frame. So the room needed ahead of the viewport isn't a number of px but

    need = max(48, 3 · |v|)

When less is left, the canvas moves and puts all its spare height in front: 256 − 48 = 208 px, two frames at 100 px each. At the ends of the document it stops: there is nothing to light beyond them.

**Draw the spare part only when it can be seen.** The canvas is 256 px taller than the screen, and a flickering candle on a still page would pay for that on every frame. So while frames follow each other within 100 ms and the page isn't scrolling, a scissor rectangle limits shading and compositing to the viewport ± 96 px. A WebGPU canvas starts every frame empty, so the rest is then blank, and one whole frame 200 ms after the last change, or on the first scrolled frame, fills it again.

**Sunlight through leaves is round.** A small gap between leaves works as a pinhole camera: it projects an image of the sun, which is a disc, whatever the gap's own shape. The pattern keeps one disc per cell of a grid (centre, radius and brightness from one hash), and the light at a point is 1 − Π(1 − discᵢ) over the 3 × 3 cells around it, so overlapping discs brighten without a seam.

**What "bolder" means.** Lighting people talk about key and fill: the main light, and what softens its shadows. Here the key is the strongest light that isn't the sky, and the sky is the fill. Most of what people call dramatic or calm is the ratio of the two, so `bolder` strengthens and lowers the key (lower means longer shadows) and takes fill away, and `quieter` does the opposite. At night the fill never drops below 0.24, where muted text can still be read.

**When a pattern stops being one.** Window panes hang d px above the page and blur like any shadow from there: σ = softness · d under a sun, size · d / (h − d) under a lamp at h. Past a quarter of a cell the shapes run together, so the critique reports σ / cell > 0.25, and `softer` stops there.

## Only the shading that shows (Phase 27)

**Two draws for the composite.** At medium and low quality, light is worked out on a ½- or ¼-size texture and stretched back over the page. Away from edges a pixel only blends the four texels around it; at an edge that would smear one surface's light onto another, so the pixel is shaded from scratch. Both used to be one shader with an early exit, but a GPU sets aside room for the whole shader whichever way a pixel goes. Now a shader of a few lines covers the canvas, and the full one is drawn only where an outline is near.

**Finding those places.** The pass that sorts slabs into 16 × 16-texel tiles also asks, for each quarter of a tile: does an outline pass within reach? A rounded box's signed distance grows with |x| and |y| from its centre. So over a square of points it is smallest at the point nearest the centre and largest at the farthest, and two distances settle it: if even the nearest point is well outside, or even the farthest is well inside, no outline comes near. It may say yes too often, which costs a little; saying no wrongly would leave a hole, so a test checks 400 random slabs texel by texel.

**Texels nobody reads.** The stretch never uses a texel beside an edge, so that texel isn't shaded at all.

**One renderer per page.** The scene (lights, themes, presets) is the core. It asks the browser for a GPU and, at the same moment, for the WebGPU renderer's file: the canvas, the layout reader, the passes and their shaders. Without WebGPU it asks for the CSS fallback instead, and never for the other.

## Light in any shape (Phase 31)

**One frame for every shape.** A `beam` leaves an opening and goes along the page. Everything about it is worked out in its own frame: `a`, how far along the light a point is, and `b`, how far to the side. In that frame the light always goes down, so turning it is only a change of coordinates.

**Rays from an opening.** The two edges of a cone would meet at a point behind the opening. The obvious way is to find that point and shine from there, but a straight beam has none (it is infinitely far away). Instead: at `a` the light is `H + a·tan` wide to each side, H half the opening. A point at the share `b / (H + a·tan)` of that width was reached by the ray that left the opening at the same share of *its* width. It is the same ray, and with no spread it is simply straight. Shadows are cast from there, so they fan out as the light does.

**Inside or outside.** Each shape is a signed distance `s`: negative inside, 0 on the outline. The light fades over ± f around 0, so half brightness is always exactly on the outline, however soft it is. For light from an opening f grows with `a`, like a penumbra: sharp at the shade's mouth, soft across the room. An outline of your own is a polygon: the distance is to its nearest edge, and a point is inside if a line to the right crosses an odd number of edges.

**Fading.** `(1 − d/R)²`: full at the opening, a quarter half way along, and flat where it reaches 0, so the end shows no line. A lamp's inverse-square law would be so bright at the opening, and so dark soon after, that the cone would hardly show.

**A glow like a photo's.** A lamp is thousands of times brighter than what is around it, so on film or in the eye it overexposes every colour, not only its own: a red neon tube is nearly white inside a red glow. So the core adds white to the light's colour and lets the exposure curve clip it. The halo around it is light scattered in the lens. It falls by a power of the distance, and its colour is raised to a power that grows as it thins: `(1, 0.3, 0.6)²` is `(1, 0.09, 0.36)`, the same hue but deeper. Both parts only ever fall with distance, so there can be no ring.

**The same without WebGPU.** The function is also written in TypeScript, for the tests. The fallback runs it over a grid of up to 256 × 256 cells, stores the result as the alpha of a small picture, and lets the browser stretch it. Moving the light only moves the picture.

## A header that keeps its shadow (Phase 32)

The page's canvas scrolls with the page. That is right for cards and wrong for a header that is fixed to the screen: until the next frame, its shadow leaves with the page. So fixed elements get a second canvas that is fixed too.

What goes on it? Not the header's shadow: shadows under several lights aren't separate layers. The canvas below has already made of the page `P` the colour `P·(1 − aₐ) + Lₐ`. It should be `P·(1 − a_f) + L_f`. A layer with colour C and opacity b on top gives `C + (1 − b)·(P·(1 − aₐ) + Lₐ)`. For that to be right whatever P is, the parts with P and the parts without must match separately: `1 − b = (1 − a_f)/(1 − aₐ)`, and `C = L_f − (1 − b)·Lₐ`. An element only takes light from what is below it, so the ratio never passes 1.

**Lights that belong to elements.** `at` and `target` name an element. Asking the browser where it is costs a layout, so it is asked only when something could have moved it: a size changed, markup or a style changed, a font arrived, the page scrolled under something fixed. A CSS transition moves an element with no such sign, so while one runs over it, and only then, it is asked every frame.

## What is on top is higher (Phase 63)

**Two orders.** A page has a painting order (`z-index`, position, place in the document) that says what covers what. The lighting has heights. Nothing ties the two together, and where they disagree the picture is impossible: a menu painted over a card, with the card's shadow painted over the menu. Reading the whole painting order would mean building the browser's stacking contexts again. But only two kinds of element are regularly on top of others: what opens, and what stays while the page scrolls. Both can be told by their style.

**What opens.** An element that appears out of the flow, over the rest and with a face of its own gets the height `max(14, h + 10)`, where `h` is the highest it covers. Its data-depth is that less the height of what it is in, since heights add up.

**What stays.** A header is over the cards that scroll under it, one after the other. Raising it only while something taller is under it would make its shadow jump as cards come and go. So the question isn't what is under it but what *can be*: scrolling moves things straight up and down, so anything that shares some of its width and that the page scrolls far enough to bring there. It stands 3 px over the highest of those, always. For a `sticky` element only what is in the same container counts, as it never leaves that.

## A hole is a shadow turned round (Phase 67)

**The question.** A search field sunk 6 px into a card: which points of its floor does the sun reach? Those from which a ray to the sun leaves through the opening instead of meeting a wall.

**The answer is already there.** Think of a plate exactly as large as the opening, lying where the opening is. A point is in that plate's shadow if its ray to the sun meets the plate. That is the same ray and the same outline, so *the light on a hole's floor is the shadow its opening would cast*: `light = cover(opening at the rim, seen from the floor)`. The cover of a blurred, moved and scaled rounded box is what the engine works out for every shadow, soft edges, lamps and all. Under the sky it is the box blurred in place, which leaves half the light at the foot of a wall and a quarter in a corner: what is called ambient occlusion.

**What is around isn't above.** The floor is lower than the card the hole is in, so by the usual rule the card, which covers it, would shade all of it. Whatever comes before the hole in the page and is no higher than its rim is what it is cut into, and is passed over. What comes after it is in it, or on top.

**Without WebGPU** an inset `box-shadow` is the same thing: the browser draws it outside of a blurred and moved copy of the box. The offsets and the blur are the engine's own numbers. Letters have no inset shadow in CSS, so an SVG filter makes one: fill everything that isn't the glyph with shade, move and blur it, and keep what falls inside of the glyph.

## A round edge is a top that leans (Phase 68)

A card that is tilted is lit by how far it leans: `n · ℓ − ℓ.z`, what its top gets of a light less what a level one would. An edge rounded over `b` px is a top that leans differently at every point, so the same formula lights it, given the lean at that point.

**How far it leans.** For each axis apart: 0 until `b` px from the side, then growing to 1 at the side. For a circle of radius `b` that is `(x, y) / b`, which is exactly how the surface of a ball leans. For a box it is a pillow. The direction to the nearest side would seem the natural choice, but it jumps from one side to the next at the diagonals, and draws a crease from each corner like the lid of an envelope. Where a corner is rounder than the edge there is no such jump, and there the direction to the outline is used.

**No line where it starts.** The eye is quick to find a place where a slope begins at once, even with no step in brightness (a Mach band). So where a flat top is left, the growth is squared: it starts from nothing.

**Letters.** A glyph has no formula for how far its outline is. But blur the shape over the width of the edge, and it falls from 1 inside to 0 outside; the direction it falls in is the way the edge turns, and how fast it falls is how steep it is. Two reads of the blurred shape on either side of a point, for each axis, give both. (Without WebGPU the same hill is lit by the browser: SVG has a filter for it, `feDiffuseLighting`.)

## A grain is a slope (Phase 70)

Leather isn't a pattern of light and dark. It is a pattern of slopes, which light turns into light and dark, another way for every light. So a texture here gives no colour, only how the surface leans at each point, and goes the way of a tilted card and a round edge: `n · ℓ − ℓ.z`.

**Where the slopes come from.** Each texture is a formula of the position, in px of the element, so it needs no image and moves with its element.

- *Leather* and *hammered metal*: a point in each square of a grid, shaken out of line. A place leans by where it is from the nearest point: away from it on a dome (leather), towards it in a dent (metal).
- *Linen*: on every other square of a checkerboard the upright thread is on top, on the rest the level one; each is round across.
- *Plaster*: a height that is random at the corners of a grid and smooth in between. Its slope is worked out by differentiating the formula, not by sampling it twice.

**Seams.** "The nearest point" changes at once where two are as near, and that hard line comes out jagged when light is worked out for every other pixel. Instead all nine points around are averaged with weights `e^(−k·d²)`: the nearest wins nearly everywhere, and hands over softly.

**Too fine to draw.** A thread of 3 px can't be drawn with a texel every 2 px; it would turn into a coarser pattern that isn't there, and crawl. The relief flattens as a thread nears a texel and a half.

**Without WebGPU.** The same formulas, in TypeScript, give the slopes for one small square. Each dot gets black or white, as strong as the shade that slope has under the light at the element, and the square is repeated as the element's background, behind its text. For that it has to meet itself without a seam, so the random numbers repeat after as many cells as the square is wide. The slopes don't depend on the light and are kept: a lamp that moves costs one pass over the square, not the whole relief again.

## The outline CSS gives a box (Phase 85)

A box is lit by a formula: how far a point is from a rounded rectangle. CSS can cut a box into anything, and there is no formula for anything. So an element that isn't a rounded rectangle is drawn, once, as a small picture of its outline, and the shader looks its shape up there.

**The browser draws it.** Reading `polygon()`, `inset()`, `path()`, `shape()` and the rest would be a second CSS engine. Instead the edge of the box is written as an SVG path, and the element's own `clip-path` and `mask` are put on that path. They work there as on a box, percentages too. The page isn't looked at: the picture is made from computed styles only.

**Text over several lines** is a box on each, and the path has a loop for each.

**Corners.** `corner-shape` bends a corner along a superellipse, `|u|ⁿ + |v|ⁿ = 1` with `n = 2^k`: a circle for `k = 1`, a squircle for 2, a straight cut for 0, and turned about to a hollow below 0.

**Squircles are cheaper.** On its diagonal, a corner of radius `r` stays `r · (1 − 2^(−1/n))` from the box's corner, on each axis: 0.293 r for a circle, 0.159 r for a squircle. So a squircle passes where a circle of `0.159 / 0.293 = 0.54` of its radius does, and nowhere do the two differ by more than about 1 % of the radius. Up to 30 px that can't be seen, and the box keeps its fast formula.

**Without WebGPU** the browser cuts such an element's `box-shadow` off with the rest. The same path goes into an SVG over the page, through a filter that blurs and moves it for each light, and then takes out what lies on the shape itself: only the shadow is left, beside an element that nobody touched.

**How deep inside.** Some materials glow near their edge, so the shader has to know how far that is. The sharp picture says only "inside". But blurred by σ, a straight edge covers Φ(t/σ) of a point t px inside of it (Φ is the bell curve's running total), and turning that round gives t back: `t ≈ σ · ln(c / (1 − c)) / 1.7`, good to about 3 σ.

**Smooth halos.** A soft shadow is the picture, blurred. Blurred copies exist already, each half the size of the last, and a wide blur reads a very small one. A graphics card fills in between its texels with straight lines, and the eye finds every place where a line bends: the halo looked built of blocks. Weighing 4 × 4 texels by a cubic B-spline has no such bends. The spline blurs by itself (σ = T/√3 for texels T wide, 0.645 T with the texel's own width), so the copy is chosen a little finer: `T = 1.55 σ`.

## Light that knows what is there (Phase 92)

**Half there, or see-through.** Two things let light by: glass (its material passes a share T) and an element that is faded (CSS `opacity` o). They are not the same. Glass colours the light that comes through; a half-faded card is there on half of the page, so to speak, and its other half is just air. A slab is packed with one number, how much light it keeps back, `a = o · (1 − T)`. The shader knows T from the material, so it can take the two apart again: `o = a / (1 − T)`, and what is kept back of each colour is `o · (1 − T · tint)`. For a card T is 0 and that is just `a`, for glass that isn't faded it is `1 − T · tint`.

**Only a border.** `data-depth-shape="frame"` draws the outline of Phase 85 with a second path inside of it, narrower by the border on each side, and fills what is between the two (the even-odd rule). A corner's inner radius is the outer one less the border, as CSS has it. Where a side is transparent, it is cut away along the lines where two sides meet: from the corner of the box through the corner of the inside.

**Metal is never flat.** A highlight is bright where the surface's normal lies between the light and the eye. On a flat top the normal is the same everywhere, and so is the angle to a sun: brass was one plain yellow. A real sheet always bows a little. So on metals the normal leans out by 0.18 at the middle of each side, `n = normalize(n₀ + 0.18 · metal² · p / half)`, as on a very shallow dome, and the formulas that were there already make the rest: lighter towards the light, darker away from it, the sheen on the near side.

**Holding light back without a line.** So that text stays readable, the glow on a card is held to what its own ink can take. That began 6 px inside the edge, all at once, and near a lamp at night the difference was large: a frame. Now it sets in over those 6 px. What is held back is the broad glow alone; a glare is a small glint, and is screened over what is left, `g + b · (1 − g)`. Taking the excess off the sum of both changed the colour: the sum is near white and can't get whiter, the excess is yellow on brass, and white less yellow is blue-grey.

**A caustic on a dark floor.** Light that glass focuses is seen by what the floor gives back of it, so a dark page shows next to nothing. Added in full it was two thin lines round the shadow.

**Light in the stylesheet** (`penumbra-light/css`, ADR 0048). CSS has no event for "this property has a new value". So the module reads the page's rules once, for the selectors of those that set a `--lit-` property, and asks only the elements these pick, only when something happened that can change them. The selectors are a net, not an answer: `.card:hover` is looked up as `.card`, and what the card has right now is asked of the browser. How far to look depends on the selector. For `.card:hover` only what the pointer touched can have changed; for `.list:hover .card`, all of the cards may.

**A sheen without WebGPU.** On a level surface seen from above, a lamp `h` px up and `d` px to the side is reflected by `n·h = √((1 + h/√(d² + h²)) / 2)`. The shader raises that to the material's shininess at every pixel. The fallback does it at seven distances and hands them to a `radial-gradient` behind the element's content, centred under the lamp; for brushed metal it is an ellipse along the grooves. A tube or a panel is a capsule in three pieces side by side: half of a round gradient at each end and a `linear-gradient` between them. It is written again only when a lamp or an element moves, and never for the cursor's light.

**A pattern without WebGPU.** The engine asks at each point of the page where on the sheet its light came through: under a sun `q = p − step · d` for a sheet `d` px up, under a lamp at `l`, `h` up, `q = p + (l − p) · d / h`. CSS works the other way round, it lays things down, so the formula is turned round: `p = (q − l · k) / (1 − k)` with `k = d / h`. That is a matrix, and a matrix is a CSS `transform`. One small tile of the pattern is drawn once and repeated on the sheet as its mask, and the transform does the rest: the shift, the turn, and the enlargement under a lamp. The sheet covers only what is on screen and a little more, and starts a whole number of tiles from its own beginning, so when it moves along with a scroll the slats stay where they are.

**Night without WebGPU.** Both renderers use one curve now: light `E` makes a dark room `1 − e^(−2E)` bright. The dark is a layer over the page, as opaque as the sky and a moon leave it, and each lamp takes it off again where its light lands, by the same curve.

## Colour that moves (Phase 95)

**Between two colours.** Mixing the numbers a screen is sent gives a muddy middle, so the mixing is done in OKLab, where equal steps look equal: `L` is lightness, and `(a, b)` a place on the colour wheel. In a straight line from blue to orange lies grey, the middle of the wheel. A light on its way from one to the other is never grey, so the way goes round the wheel instead: the hue `h = atan2(b, a)` turns the shorter way, and the chroma `√(a² + b²)` goes evenly from one's to the other's.

**A gradient along a light** is one moment in time and another. The near end has the colour of time `t`, the far end that of `t − lag`, and the shader already mixes a light's two ends by how near each is. So nothing is new on the GPU: two colours change, 30 times a second.

**Without WebGPU** a colour is a custom property that the browser knows to be a colour (`@property`). The gradients and the halos name it, and an animation changes it. Left to run, an animation has the browser work out styles 60 times a second for a colour that hardly moves. So it stands still, and one timer sets the time of all of them, 12 times a second: 12 ms of style work a second and not 54.

**Drift.** A lamp's place is moved by two sines with periods that have no common multiple in sight (23 and 37 s across, 29 and 41 s down), so it never seems to repeat. Where it starts in them comes from its own position: no two lamps move together.

**The glow of a card, on what stands on it.** A glare falls off with the distance from the outline, `e^(−d²/c²)`. Inside of the outline that distance was taken for 0, which put a button on a glowing card under all of the rim's light. It counts inwards now as well.

## Neighbours of a light, without WebGPU (Phase 100)

**A shadow is a share of the light.** Where one light of several is blocked, only its part is missing. Each light has a weight `w = s / (1 − s)`, with `s` its strength times how much of it gets there, and the sun and the rest count as 1. So the shadow of light `i` is `wᵢ / (1 + Σ w)` dark: a half for a lone light of strength ½, a third where a second one as strong shines as well. The coloured light that lies over the page is cut out of a shadow by the same thinking: only the share of the tint that was that light's.

**A raised top under an open sky.** On a dark page a shadow has nothing to darken, so height shows by the top being lighter: `0.12 · (1 − e^(−z/16))` of white. The shader screens it over the page, `c + a(1 − c)`, and that is what painting white at an opacity of `a` gives. An inset `box-shadow` wide enough to fill the box paints it over the background and under the words.

**What is turned.** The browser turns an element's shadow along with it, but the sun doesn't turn. So an offset `(x, y)` is turned back first, `(x cos θ + y sin θ, y cos θ − x sin θ)`, and the browser's own turn puts it right.

**Letters of a turned word** are drawn one by one where the browser says they are, and it only tells the upright box around each. The middle of that box is still the middle of the glyph, whatever the turn, so the middles are taken back through the inverse matrix and the glyphs are drawn round them.

## The shadow of a word (Phase 101)

**Drawn again, not read.** The engine never sees the page's pixels. It asks the browser where each word is (a `Range` around it) and draws the word there itself, with the font, case, spacing and direction the page gives it. A whole word at a time: in Arabic the form of a letter hangs on its neighbours, and an emoji can be five characters that only mean something together.

**An icon takes its surroundings along.** An SVG made into an image is a document of its own: no stylesheet of the page's reaches it, and no `<symbol>` from elsewhere. So the computed style of each part is written onto a copy, and what it names by `#id` is put inside, until nothing is missing.

**A shelf with 32 places.** Shapes lie in one texture. When it is full, those more than a screen away give up their place to what is in view, and ask again when they come near.

## What the page puts over it (Phase 102)

**A plate that casts nothing.** The canvas is over the whole page, so with WebGPU the light doesn't know that a header hides a card. For each positioned element with a background, the engine compares where it and the lit elements are painted (CSS 2.2, appendix E: the `z-index` of the outermost ancestor that has one, then the order in the document). One that is over a lit element becomes a slab 3 px above it with an opacity of 0 and a material that is all zeros: a surface that shadows from below can't reach, with no shadow and no edge of its own.

**Only the hole moves.** While a page scrolls inside its canvas, its lighting stays as it is, but a header stays with the screen, and so does the hole for it. If all that is fixed only covers, and no lamp shines on it, the picture is drawn once without the hole and kept. Each frame of the scroll copies it and cuts the hole where it is now: a copy and six vertices instead of the whole page's shading.

**Laid on each other.** The same order holds among lit elements. Each pair that overlaps gives an edge, from the one below to the one above, and every element above has to be higher than the one below: a little (1 px) if they were given the same height, 3 px if it was given less. What is on an element goes up with it, so one pass may upset another, and it goes round until nothing changes. It ends, as an order of painting has no circles. Finding the pairs takes a sweep from the top of the page down: an element is compared only with those that start before it ends.

**Corners as CSS fits them.** Where two radii along a side are longer than it, CSS makes all four smaller alike, by `min(side / (r₁ + r₂))`. So a single corner can take up a whole side, as in a half circle. The formula for a rounded box mirrors one quarter of it and can do half a side at most: a larger corner is drawn as a shape. What a scroll box cuts keeps a box: a corner loses about 1.7 px of radius for each px that is cut off beside it, which follows the chord of a circle closely while little is cut.

**A ring is a part of the element.** A focus outline lies outside the box, where its shadow is darkest. The slab grows by the ring's width, so the shadow starts beyond it.

**A shape waits under the page.** Until the shaders that know shapes are compiled, a word was a box. Its slab is now packed 4096 px too low, and only the function that also reads which shape it is lifts it back up. So a shader that knows no shapes neither shades nor lights it, at no cost to either.

## In a list, and only there (Phase 103)

**One bit for each list.** Is the pixel in the box that clips this card? Asking the box itself, for every card near every pixel and light, took a third of a frame. But the search for the surface a pixel is on goes over everything near it once anyway. So each box that clips has a number `n` from 1 to 31, and where that search finds the pixel in it, it sets bit `n` of an integer. A card in box `n` counts, as a surface and for its shadow, only if

```
(boxes >> n) & 1
```

is 1. A box comes before what is in it in the order of the page, so the bit is there in time. Bit 0 is the page and always set.

**Nothing is cut any more.** With that test, a card at the edge of its list can stay as large as it is. A cut slab ended at the edge of the list, and had what every slab has at its end: a bevel that catches the light, and a shadow that starts a little beside it. A real card goes on under the frame. The same for a circle: what is left of one isn't a box with round corners, but all of it, seen through a window, is right to the last px.

**A window for a list that isn't lit.** It has no slab, so while it cuts something it gets one: level with the page and clear, so that it is no surface and casts nothing. It ends only on the sides that cut.

**Edges between coarse texels.** A shape is a picture of 128 texels across, how much of each it covers. On a fine screen a texel can be three px wide. Read in straight lines between texel centres, an edge that slants goes up in steps. Averaged over 4 × 4 texels with a smooth weight, coverage `c` across a straight edge is a bell curve's running sum with `σ = 0.645` texels, whatever the slant, so the distance to the edge is `σ · Φ⁻¹(c)`. That is off at a sharp tip or a fine stroke. There the two answers disagree, and the first is kept.

## By a lamp, without WebGPU (Phase 104)

**Light under the night.** The GPU darkens the page and then adds the lamp's light, `b · room + light`. In CSS the night is a layer over all others, so it dims the added light as well, `(b + light) · room`. Where the lamp is at a share `r` of its full light, the night keeps `1 − d (1 − r)`, with `d` how dark it is without a lamp. So the light is divided by that before it goes in.

**How much of a pool another takes.** Pools that lie over each other share one veil, by how far they overlap. That was the same both ways, so a glowing button in the reach of a lamp halved the lamp all over the page. It now counts as the part of the area it covers, `(r₂ / r₁)²` at most.

**Five parts of a layer.** When the mask of an element changes, the browser paints all of it. A list that scrolls changes the holes in it alone, so the layer is cut along the list's edges, and only the piece in the middle changes.

**A look only when something moved.** No event says that an element is elsewhere. What can move one does: a style, a class, a scroll in a box, a transition. Each asks for one look in the next frame, and it is painted only if a box is 0.3 px from where it was *painted* last. From where it was last *measured*, slow steps would never add up. For an animation without an end the next look waits twelve times as long as the last one took.

## A window that stays (Phases 105 and 106)

**Something fixed in something that scrolls.** Without WebGPU the lamp's layers have holes round what is lit, and they scroll with the page. A header stays, so the holes ran across it. CSS can't show a part of what scrolls through a window that stays, but it can do the opposite: a mask on an element that scrolls cuts its fixed children too. So the part to fill is said the other way round. A patch over the layer, cut to the holes, holds the layer once more without holes `L`, and over it a fixed white sheet `S` with a window where the header is. The patch multiplies the page `p`:

```
in a hole, under the header:   p · L     what the layer does elsewhere
in a hole, beside the header:  p · 1     nothing, the hole stays
outside of the holes:          p         no patch there
```

On a dark page a layer adds light, and "nothing" is black: `1 − (1 − p)(1 − L)`. The browser moves all of it by itself, so nothing is painted while the page scrolls.

**Windows that lie over each other.** The sheet is one path, filled by the even-odd rule: a point is in it if a ray from there crosses its outline an odd number of times. Two windows on top of each other would cross twice, and close. So each window loses what the ones before it have: up to four boxes are left, above, below and on both sides.

**What answers to a hand.** `element.animate()` moves things without an event. But something starts it, most often a pointer, a key, a scroll or a change of the page. A moment after each of those the engine asks the browser for its animations, once the frame's own work is done, when the answer costs nothing.

**A shadow by night.** By day a lamp's shadow takes a set part of the light, its strength. By night the lamps are all there is, so what one of them doesn't reach is as dark as the room is without it. With `E` all the light at a point, `e` this lamp's and `room(E) = floor + (1 − floor)(1 − e^(−2E))`, the shadow takes `1 − room(E − e) / room(E)`: nearly all of it under a single lamp, half under two. The light a night adds to a dark page is a layer over everything, so that shadow is cut out of it too. On a card, which is kept whole in that layer, the cut is taken from what is kept: `A` without `B` is all but (`B` and all but `A`), which `mask-composite` can say.

**A list under a scale.** `getBoundingClientRect()` is in px of the screen, `clientWidth` in the element's own. Their ratio, `width / offsetWidth`, is how much `zoom` and all the `scale()`s around it enlarge it. As `offsetWidth` is a whole number, the ratio is only used where it differs from the zoom by more than that rounding.

## A night in colour, without WebGPU (Phase 107)

**Adding light with `screen`.** By night the page is multiplied by the light in the room. In each channel that is `1 − (1 − f) · e^(−2 ΣE·c)`: `f` is what a night leaves, `E` a lamp's light at that point, `c` its colour in that channel. The exponential of a sum is a product of exponentials, and `screen(a, b) = 1 − (1 − a)(1 − b)` is a product as well. So each lamp is one gradient of `1 − e^(−2 E·c)`, all of them are screened over the colour `f`, and the result is multiplied with the page. That isn't close to the shader, it is the same formula.

**A tube is not a point.** Each point of the page is lit by the part of a tube that is nearest to it, so points at the same distance form a capsule. CSS has circles and ellipses only, and an ellipse as long as the tube is bright just in its middle. The light is worked out on a grid of some 256 cells instead, `falloff(distance to the segment)`, and drawn once as a small picture that the browser stretches.

**A shadow over a layer that adds light.** The shadow `s` is on the card `c`, and the night's light `a` lies over both: `c(1 − s) + a`. What it should be is `(c + a)(1 − s)`. Cutting `a` out of the layer is exact, but paints the layer anew. For the cursor's light, which moves all the time, a second shadow lies on top instead. With `a ≈ c` it has to take `s / (2 − s)`.

## Lamps by night (Phase 108)

**How much a pool throws back.** The bright patch under a lamp is a dim light itself, and lights the rest of the room. How much depends on how large it is: light that spreads from a height `h` lands on an area that grows with `h²`. So its share is `h² / (h² + 30²)`: 0.98 for a lamp 200 px up, 0.04 for a backlight 6 px over the page, which had a spot of its own in the middle of the card above it.

**A light under a card** is a few px over the page. By the inverse square law it is gone after a few px, and that holds for a bare lamp. Here the light bounces between the card and the page until it is out at the edge, so it comes from all of the gap. It is reckoned from 30 px up, within the same reach as by day.

**What shines isn't lit.** A surface shows the light that falls on it times its colour. A lamp's own face shows its own light, whatever the room does. By night an element with `data-light` in the colour of its face is left as it is.

## Light that is cut, by night and without WebGPU (Phase 109)

**A shadow is a light that is missing.** By night the room at a point is `1 − (1 − f) · Π e^(−2 Eᵢcᵢ)`, one factor for each lamp. In the shadow of lamp 2 its factor is 1, and nothing else changes. In the night's layer the lamps are screened over each other, and `screen(a, 0) = a`. So if a lamp has a layer of its own, its shadows are painted there in black, and what is left is the room without that lamp: right where another lamp shines too, and right where this one never reached, as black on black is black. The slats of a blind are the same thing as a shadow.

**Half open isn't half as bright.** Behind the soft edge of a slat a point has the share `o` of the light, and the room there is `1 − e^(−2Eo)`, not `o` times what it is in the open. With `2E = 2.4` half of the light gives 77 % of the brightness. So the picture of the slats has `(1 − e^(−2Eo)) / (1 − e^(−2E))` in it.

**Stripes break at an edge.** A sheet of blinds hangs `d` px over the page. A sun moves its image by `d · cot ε`, and on a card `z` px up by `(d − z) · cot ε`. The difference is `z · cot ε`, the length of the card's own shadow, and one sees by it how high the card is.

**Air.** A lamp `h` px up lights the page by `(1 + d²/h²)^(−3/2)`: the square of the distance, and the slant of the light on the page. Air has no slant, so it is `h² / (h² + d²)`: the same to the power of ⅔.

**On a dialog.** An open dialog is in the browser's top layer, over every `z-index`. A second sheet of night is shown as a popover over it, cut to its outline. (A manual popover takes no focus and closes nothing.)

## A day's shadows, without WebGPU (Phase 110)

**Lights fill each other's shadows.** A light of strength `s` is worth `w = s / (1 − s)` of the page's own light. With several, the page has `1 + Σ w` in all, and a shadow takes one of them away: it is `w / (1 + Σ w)` dark. One light of 0.5 has `w = 1` and a shadow of `1 / 2`, as its strength says. Two of them have a shadow of `1 / 3` each, and where both are blocked `2 / 3` is missing.

**A shadow ends where its light does.** The page keeps `1 − s · E · c` of its light at a point, `E` the light that would be there and `c` how much of it is covered. A `box-shadow` is `c` times one number. So the shadows are painted at full darkness in a layer of their own, and the light decides in each pixel how much of them counts. The layer is multiplied with the page, and white of an opacity `1 − E` over the shadows leaves `E` of them: `(1 − E) + E · shadow`. A mask of `E` is the same sum, but the browser has to set the layer aside for it, which took as long as all the rest. Beside a spotlight `E` is 0, and so is the shadow.

**When that is worth it.** Over a card much smaller than the light's radius `E` hardly changes, and a `box-shadow` is as good and costs nothing. Past 0.3 of the radius to a side it shows, and there the layer is used.

**A lamp's shadow is larger than the thing.** From `h` px up, over something with its top at `z` and what it stands on at `z₀`, the shadow is the shape about the lamp's foot, `(h − z₀) / (h − z)` times as large. For a cut-out that is a move of its middle and a scale, in SVG.

**A window in a layer that scrolls.** In a layer that is multiplied with the page white does nothing. So to keep its shadows off a header that stays, something white lies over them in the layer, fixed to the screen, with the header's outline.

**Three spotlights.** In the light of one of them the other two are missing: the page is short of `Σ w (1 − E) / (1 + Σ w)`, a sum over all of them. Masks and layers multiply, and a product of cuts comes to nothing where any one of them is 0, so a card in one cone had no shade at all. The sum is worked out on a grid of 8 px and drawn as one picture.

**Shafts in the air.** Hazy air at a point glows as much as the way from there to the lamp is clear, what is near counting for more: weights `e^(−2t)`, `t` from 0 at the point to 1 at the lamp. The shader walks along that way in 16 steps. On the CPU a box is on it from `t₀` to `t₁`, and the weights between those add up to `(e^(−2t₀) − e^(−2t₁)) / (1 − e^(−2))`, so each box is one step. Air changes slowly, so one point every 12 px is enough: a small picture that the browser stretches, as the mask of the lamp's glow. It takes some milliseconds, so while something moves the last one stays.

**Between day and night.** With `n` of a night the page has `room − (1 − n)(1 − k)` of its light, `k` what the day's shadows leave. Two layers can only multiply: `room · (1 − d)`. They are equal for `d = (1 − n)(1 − k) / room`. Without that division the shade beside a spotlight was too bright at dusk, though by day (`room = 1`) and by night (`1 − n = 0`) it was right.

## Light over the shade, without WebGPU (Phase 111)

**Light is added last.** Beside a spotlight half of the page's light is missing: the page is multiplied with 0.5. A halo is light on its way to the eye, so it goes on top of that: `page · 0.5 · (1 − β) + colour · β`. As a `box-shadow` it was under the layer that multiplies, `(page · (1 − β) + colour · β) · 0.5`, and green came out as navy. So the halos are drawn over the layers there.

**A light fills the shade.** The page has `W = 1 + Σ w` of light, and beside the cone `w` of it is missing. One light more, worth `v`: `w` of `W + v`. The shade is `W / (W + v)` times what it was, so `v / (W + v)` of it goes. A backlight reaches the page and not the faces of the cards over it. There a veil in the page's own colour does it: over the shade it is lighter, and over the lit page it changes nothing, as it is that colour.

**A lamp is only missing once.** Where the shadows of a card and of a button on it fall on the same spot, that spot misses one lamp. Two `box-shadow`s give `0.5 · 0.5`. In one layer all shadows are painted in full, black on black is black, and the layer's opacity says once how dark they are. Each thing casts on every height below it, by `(z − z₀) / (h − z)` of its way from the lamp's foot, and white sheets with the outlines of the cards, one for each height, keep the lower shadows off the higher faces.

**The night of a dark page.** Between white walls a lamp's light comes back from everywhere, so a night leaves 12 % of a light page. Dark walls throw nothing back, and it leaves 5 %. With one number for both, a dark page was twice as bright by night as it should be.

## Light on words, and through your own shape (Phase 112)

**Holding light back without knowing the px.** The shader knows the light `L` at each point and takes `min(L, cap)`, `cap` the most that the words there bear. CSS can't ask for a minimum, but it can multiply: a mask that lets `cap / L` through where `L > cap`, and all of it elsewhere, gives the same. Round a lamp `L` only depends on the distance, so that mask is a radial gradient about the lamp, cut to the card.

**On top of a card that is held.** A button on it may bear more. Under a hole that lets `a` through it wants `b > a`, so `(b − a) / (1 − a)` is put back over it: `a + (1 − a) · (b − a) / (1 − a) = b`.

**The same leaves everywhere.** Where a gap in the leaves is comes from a hash, a function that turns a cell's number into one that looks random. The usual one in shaders, `fract(sin(x) · 43758)`, takes the last digits of a sine, and those are rounding errors: other ones on each GPU. Multiplying and shifting whole numbers has no rounding, so the leaves are at the same place in WGSL and in JavaScript.

**A hole of any shape.** A pattern with an `outline` is a screen with one hole in each cell. The distance from a point to the hole's edges, less than 0 inside, blurred over `±f`, is how open it is there: `0.5 − d / 2f`. That needs no texture and is sharp at any size. The points lie among those of the beams' outlines, which fill the same list from the other end. Blurred past half a cell the holes run together, and what is left is their area.

**The edge of a cone.** Beside a spotlight the page is dimmed by `1 − s (1 − E)`, `E` how much of the cone lands. Behind a slat inside the cone the same light is missing, so all of it has to come to `1 − s (1 − E·o)`, `o` how open the pattern is. With `E` alone as the strength of the pattern's layer, both were half there at the edge, `(1 − s/2)²` and not `1 − s`: a pale ring. The layer has to take `s E / (1 − s + s E)`.

**What the walls throw back.** In a room by night the light of a lamp on the page comes back from it, a little everywhere: `I · 0.07 / (1 + d² / r²)`, `r` 2.5 times as wide as the pool. Without WebGPU that is one number for the whole room, taken where nothing else shines: far out by a lamp, right beside the cone of a spotlight.

## Light on a face that the night has dimmed (Phase 113)

**Brighter by a factor.** By night the shader multiplies the page by `k`, how bright the room is there. Light from under a raised card makes `k₀` into `k₁` on the face of a lower one beside it, words and all: dark ink stays dark. A glow laid over it would grey the ink. CSS has a blend mode that divides: `color-dodge` makes `B / (1 − C)` of what is there, and with `C = 1 − k₀ / k₁` that is `B · k₁ / k₀`. At an opacity `α` it is the mix of both, so the halo's own fading works as it did.

**Light under the night.** A rim that shows as a `box-shadow` is dimmed with the face, to `(1 − t)` of its light `L`, `t` what the night takes. To have `L` again, `x · L` is laid over it: `1 − (1 − (1 − t) L)(1 − x L) = L` gives `x = t / (1 − (1 − t) L)`.

**Two layers of light.** Light adds up before the eye levels it off: `1 − e^(−G (E₁ + E₂))`. Two layers each level off their own and then add: near a lamp and under a bar at once a dark page was a quarter too bright. Half of `1 + e^(−G E)`, `E` what the other one gives there on average, is what is left of each.

## Light at once (Phase 98)

**A shadow in proportion.** A sun at elevation `ε` moves the shadow of a card `z` px up by `z · cot ε`, and blurs it by `σ = z · softness`. Both are `z` times a constant, and the constant is known before there is a page. So one CSS rule serves every card, `box-shadow: calc(z · 0.84px) calc(z · 0.84px) calc(z · 1.2px)`, with `z` from the markup: `attr(data-depth type(<number>))`. (1.2 for a softness of 0.6: a CSS blur is two sigmas.) That is all of `firstLight()`: no script, so it is there with the first paint.

**The change from one to the other** has to be in one frame, or the page has no shadows for a moment, or has them twice. The scene shows its light in full and asks for a frame; then it asks for one more callback. Callbacks run in the order they were asked for, so the second runs right after the canvas was drawn, and before the browser shows either. There it marks `<html>`, and the CSS rules stop applying.

**Many lights, one limit.** Without WebGPU each light is a layer of colour over the page. Layers multiply what they leave: four of 30 % leave `0.7⁴`, a quarter of the words under them. The GPU adds the light up first and limits the sum. CSS can't add before it covers, so each layer is thinner from the start: `1 / (1 + Σ overlap²)`, where the overlap of two pools is `1 − d / (r₁ + r₂)`, 0 for two that only touch and 1 for two in the same place. Squared, as a pool is faint well before its reach ends.
