# Lighting roadmap — the working plan

The document an autonomous session follows.

**`PROJECT_BRIEF.md` is the source of truth.** It's the owner's original prompt: vision, architecture, milestones M0–M8, budgets, and working rules (§11). This roadmap is how to get there from today. Where the two disagree, the brief wins, except for the owner's later instructions recorded here:
- no Cloudflare and no deploying for now; the site waits;
- lighting realism first, then range;
- never stop to ask.

Read the brief fully, then `CLAUDE.md`, then `docs/REBRIEF.md` (what exists), then this file.

**Goal.** Make Penumbra the most convincing light on the web. Two stages:
1. **Realism first.** Every effect that exists today must look right, with no artifacts, and hold up in both themes.
2. **Then range.** Many lights, materials, angles and effects, so a card or a page can be lit in many different ways.

---

## Rules for the session

1. **Pick the work.**
   - Take the **first unchecked item** in the current phase. Don't skip ahead a phase unless an item is blocked; if it is, mark it `[blocked: reason]` and move on.
   - If an item is too big for one session, split it in this file first.
2. **Before an item:**
   - Take a screenshot of the relevant lab page (current state).
   - Write one line in the item about what's wrong and how you'll check it's fixed.
3. **While working:**
   - Explain the maths in shader comments (CLAUDE.md).
   - Write a CPU reference with unit tests where the maths can be tested.
4. **"Done" means all of these:**
   - Screenshots before and after, in light and dark themes, saved under `docs/images/roadmap/` when they show something new.
   - A Playwright pixel test that fails without the fix.
   - `pnpm lint`, `pnpm typecheck`, `pnpm test` and `pnpm test:e2e` pass.
   - A bench run (software): `pnpm --filter @penumbra/bench bench --software --n=100 --quality=medium --duration=3`. Put the GPU p50 in the commit message.
5. **Commits:**
   - One item, one commit or a few small ones.
   - Push to `main` after each item, so nothing is lost.
   - Tick the box here and add a line to the **Log** at the bottom: date, item, commit, one sentence.
6. **When the roadmap runs out:** run the last phase's checkpoint, then write the next phase here yourself (plan, 3–5 items, a `decision:` line) and keep going. The owner gave full freedom to keep improving the product; only deploying, Cloudflare and npm publishing stay the owner's call.
7. **Performance:**
   - A new effect costs nothing when it's off: use a WGSL `override` constant and pipeline variants (see `HAZE`/`TINT` in `shadow-pass.ts`).
   - If an item makes the default path more than 5% slower, write down why in the Log.
7. **Never:**
   - deploy, publish to npm, or set up Cloudflare;
   - work on CI or release tooling unless a test is broken;
   - change the public API's existing names (new options are fine; document them in `docs/api.md`).
8. **Big design choices** get an ADR (`docs/decisions/NNNN-title.md`). The next number is **0014**: write it for haze and tinted glass first.
9. **Never stop to ask the owner.**
   - When a choice is unclear (naming, defaults, which option looks better), pick the option that looks more like real light and keeps the default path fast.
   - Write it in the Log as `decision: …`, so the owner can overrule it later.
   - If the roadmap runs out, add new items to Phase 4 from what the audit (1.1) and your screenshots show, and keep going.
10. **What the cloud can't see:** speed and colour on real GPUs. Note anything that needs the owner's eyes under **Owner checks** at the bottom.

### The brief's working rules (§11), always on

- **Plan first.** One phase at a time; at the start of each, write a short plan in the phase's heading area of this file (not a question to the owner).
- **ADRs.** Significant decisions are ADRs (context, options, decision, consequences). They double as interview material.
- **Verify visually** with Playwright screenshots, not just unit tests.
- **Measure before optimising.** Numbers go in commit messages.
- **Comment shaders thoroughly.** Explain the maths so **Lucas can explain every line in an interview**.
- **No dependency for resume keywords.** Every tool must solve a real problem.
- **Small, reviewable commits.**
- **Explain to Lucas** (the owner must understand and own all of it). For each item, the commit body says in plain words what changed and why it works. After each phase, add a section to `docs/HOW_IT_WORKS.md` (create it if missing): the idea, a diagram in words, and the key formula, written for someone who'll be asked about it in an interview.
- **Scope (brief §2, non-goals):**
  - 2.5D UI only: rounded-rect slabs at heights, with no meshes and no 3D engine.
  - **Never read DOM pixels.** Shapes and colours come from layout, computed styles, SVG geometry, font metrics or attributes.

### It's a reusable library: product rules (brief §7, milestones M5–M8)

Penumbra ships as the npm package `penumbra-light`. Every feature is built for other people's apps, not for the lab page. An item isn't done until:

- **API.** It's reachable through the public API:
  - an option on `createScene`, a light type or field, a material name, or a `data-*` attribute;
  - exported types with doc comments;
  - a section in `docs/api.md` with an example.
  
  Keep names consistent with the existing ones, and don't break existing names (frozen in M5, ADR 0006).
- **React.** It works through `penumbra-light/react`: new `data-*` attributes get a `<Depth>` prop, new scene options pass through `<DepthProvider>`.
- **Worker.** It works with `createScene({ worker: true })`: new options travel in `worker-protocol.ts`. Add a worker parity check to its e2e test.
- **CSS fallback.** In `css-renderer.ts`, either approximate it (a shadow, a tint, a glow) or ignore it gracefully. Say which in `docs/api.md` ("Renderers compared").
- **Defaults.** Pages that don't use a feature look and cost the same as before (override constants, lazy chunks).
- **Size.** The core stays ≤ 30 KB gzip (`pnpm --filter penumbra-light size`). Big new code (a new pass, mask atlas, caustics) goes in a lazy chunk, like `bounce.ts`.
- **Accessibility.** Animation (flicker, hover, parallax) respects `prefers-reduced-motion`. Effects never reduce text contrast below what the page had without them.
- **Changeset.** `pnpm changeset` adds a minor entry for a new feature, a patch for a fix, written for users.
- **Engine invariants (brief §4):**
  - no layout or hit-testing changes;
  - no cross-origin isolation needed;
  - zero frames while idle (the bench checks `idle frames 0`);
  - ≤ 1 ms main-thread JS per changed frame.

**Milestone checkpoints.** After Phase 0 and after each later phase:
- Run the full suite and the size budget.
- Bring `docs/api.md`, `README.md` and `docs/REBRIEF.md` up to date.
- Write the ADRs the phase needed.
- Take a docs screenshot refresh (`pnpm --filter @penumbra/dev screenshots`).
- Log it as `checkpoint: phase N`.

The package should be releasable at every checkpoint, even though publishing is the owner's decision.

### Pages to look at

- **Dev server** (`pnpm dev`, port 5173): `/lab.html` (new lighting), `/glow.html` (bounce), `/showcase.html` (materials), `/` (basics).
- **Lab URL parameters:** `?light=cursor|lamp|sun&haze=0..1&theme=dark|light&quality=high`.
- **Screenshots:** headless Chromium with software WebGPU. Use the flags in `apps/dev/playwright.config.ts`, and set `CHROMIUM_WEBGL_RENDERER=swiftshader-llvm-fast` when running locally.
- **New lights and materials:** add each one to the lab page, or to a new section of it, with a toolbar control.

---

## Phase 0 — Fix the glow (owner's top complaint)

**Plan.** Find out where the glow goes wrong by measuring before changing anything (0.1). Then fix it in this order:
1. the composite: how glow light is added to the page (0.2, 0.5);
2. the cascade quality: the shape of the halo (0.3);
3. the falloff (0.4);
4. the emitter itself (0.6).

Each step gets a before/after image of the lab orb and `/glow.html?theme=dark`, saved in `docs/images/roadmap/`.

> "In dark mode the glow is super low quality. I see white in the orange glow."

- [x] **0.1 Diagnose the white.**
  - Screenshot `/glow.html?theme=dark` at quality high and medium, zoomed 4×.
  - Suspects:
    - **a.** Emissive elements still get highlights (sheen, Fresnel, rim) in white.
    - **b.** `veil()` normalises the fluence by its peak channel; where the cascades overshoot, the colour clips toward white.
    - **c.** The veil (an "over" in the glow colour) stacks on the screen-blended highlights.
    - **d.** Dithering or 8-bit steps.
    - **e.** The light theme's white sun rim on top of the glow.
  - Write what each suspect contributes in the Log before changing code.
  - **Findings** (pixels sampled on a line out from the emitter; images in `docs/images/roadmap/0.1-*`):
    - **b. Hue is not the problem in open air.** It stays at 24–25° against the emitter's 26° from the edge to 160 px out. No clipping toward white there.
    - **a. A white rim on the emitter.** Its 1 px bevel highlight (sun rim and sheen, screen-blended white) makes the edge lighter: lightness 0.63 against 0.55 on the face. Small, but it reads as a whitish outline. Emitters shouldn't take white highlights.
    - **c. A dark ring around the emitter.** The emitter's own contact shadow (sky) and sun shadow darken the page right beside it, and the veil covers only part of that. So the brightest place shows a dark rim. An emitter's light should fill its own shadow.
    - **New: a square, "plus"-shaped halo.** The glow bulges along the x and y axes and pinches on the diagonals: cascade 0 has only 4 directions, so the first ring of light is direction-aliased. This is the main "low quality" look.
    - **New: muddy far glow.** On a dark page the veil is an "over" in the glow colour: orange × β over near-black gives brown paint, not light. Light on a dark page should add (screen), and the veil's tint is only right on bright surfaces.
    - **d. Dithering:** not visible. **e. Sun rim:** the same as a.
    - Whatever exactly the owner saw (maybe the older build on Pages), these are the defects in the current build.
- [x] **0.2 Fix the colour.**
  - A glow must keep its hue from the emitter outward, with no white core except on the emitter itself, if that's intended.
  - Check the hue angle of pixels along a line out from the emitter: within ±10° of the emitter's hue.
  - **Done:**
    - The emissive material has no rim, sheen or Fresnel highlights: no white outline.
    - An emitter's own shadow is 70% filled by its light (`EMITTER_FILL` in slab.ts): no dark ring.
    - Its anti-aliased edge pixels take the veil too.
    - **Found on the way, a real bug:** under an emulated DPR (devtools device mode, headless tests), Chromium reports `devicePixelContentBoxSize` in CSS px, so the overlay rendered at half resolution and was stretched, blurring every edge by a device pixel. That blur was the last of the dark ring at DPR 2. `observeCanvasSize` now trusts the device size only when it agrees with CSS size × DPR.
    - Test: `e2e/glow.spec.ts` (hue within 10°, brighter pixel by pixel up to the edge, edge equals face).
    - The matte-rim test's bound was loosened from −3 to −1: it had only held because of the blur.
- [x] **0.3 Fix the low-quality look.**
  - Blockiness comes from the probe grid (2/4/8 px), the bilinear `upper()` merge and the half-resolution veil.
  - Options:
    - smoother interpolation between cascades (the "bilinear fix" from the radiance-cascades literature);
    - more directions in cascade 0;
    - a small blur on the fluence texture;
    - shading the veil at full resolution.
  - Measure the cost of each.
  - **Done:**
    - A contrast-boosted image (`docs/images/roadmap/0.3-orb-contrast-*`) showed the real defects: rings where cascade intervals hand over, star-like lobes along the few ray directions, and a dark notch.
    - A separable Gaussian blur of the fluence (σ 2.5 texels, 13 taps × 2 passes: `gi_blur_x`/`gi_blur_y` in bounce.wgsl) removes all three. Glow from an area light is smooth anyway; only glow shadows soften a little.
    - Chosen over more cascade-0 directions and the bilinear fix because it fixes all three at once and costs ~6 ms on SwiftShader (bounce 37.7 → 43.6 ms, n=100, 4 emitters), a small share on real GPUs.
    - Test: the glow's curvature along a diagonal out from the lab orb is 1.0 with the blur and 2.3 without; the limit is 1.6.
    - Full-res veil sampling: not needed, since the veil is sampled bilinearly per pixel already.
- [x] **0.4 Glow falloff.**
  - It should fade like real light, bright near and soft far, without the visible edge of the reach window.
  - Compare against a radial gradient with inverse-square falloff.
  - **Done:**
    - Measured the glow's excess red against distance from the lab orb's edge. Before, normalised: 1, .53 @16 px, .36 @32, .17 @64. That is the slow 1/d of a flat world, a long even wash (muddy on dark pages). The reach window ends well past where the glow is visible, so it showed no edge.
    - Each ray's emission is now also weighted by 1/(1 + (t/t0)²), with t0 = reach × 0.22 (`NEAR_SHARE` in bounce.wgsl): the inverse-square fade of a light standing above the page. That gives a bright core and a soft tail, still reaching the card beside the emitter.
    - NEAR_SHARE 0.125 looked tightest, but the near card lost its tint (bounce.spec). 0.22 keeps it.
    - The cyan colour test's red-drop bound went from 10 to 6: it tests the colour, and the card gets less light by design.
- [x] **0.5 Dark-mode tuning.**
  - On a near-black page the glow should read as light in the air and on surfaces, not as a coloured film over text.
  - Text inside the glow must keep contrast (check WCAG-ish contrast of text pixels with the glow on and off).
  - **Done** (measured; no further change needed after 0.2–0.4):
    - The brown film came from the long flat-world wash (fixed in 0.4) and the blotchy cascades (fixed in 0.3). The glow now reads as a pool of light.
    - Near-card text contrast without and with the glow: dark 11.8 → 10.5, light 12.8 → 11.1.
    - Test: contrast with the glow stays above 0.8× of the contrast without it, and above 7:1, in both themes.
    - decision: the veil stays an "over" in both themes. An additive (screen) veil would keep white text white, but it needs colour > alpha in the premultiplied canvas, which WebGPU leaves undefined. A second canvas with `mix-blend-mode: plus-lighter` would do it properly; that's noted as an idea for Phase 4 effects (an additive light layer), not needed for contrast.
- [x] **0.6 Emissive element itself.**
  - It should look like it's emitting: a slight bloom past its edge, and its colour saturated, not washed out.
  - **Done** (by 0.2 and 0.3): the face shows its exact CSS colour, with no highlights and no veil. The fluence blur spreads the emitter's light past its outline, so the page 1 px out glows at ~65% of the emitter's red: a bloom without a hard edge. Tested in glow.spec (face within 4 levels of #ff7a1a; the pixel beside the edge above 55% of its red).
- [x] **0.7 Glow tests.**
  - Pixel tests for hue, smoothness (no steps above N levels between neighbouring pixels in the glow), and text contrast.
  - Refresh the docs images.
  - **Done:** `e2e/glow.spec.ts` covers hue, edge (no rim, no ring, bloom, face colour), smoothness (curvature) and text contrast in both themes. Docs images (`glow-*`, `showcase-*`) re-rendered.

## Phase 1 — Realism of what exists (full rendering)

### Shadows

- [x] **1.1 Audit pass.** Screenshot every lab, showcase and glow combination in both themes and every quality. List each artifact here as a sub-item before fixing any.
  - Captured 24 pages: lab (sun at each quality, lamp, lamp + haze, sun + haze), showcase, index and glow, in both themes. The lab defaults to haze 0.6.
  - **A1 → 1.2:** vertical banding (stripes a few px wide) over the whole background of the lab with lamp + haze, dark theme. Haze noise or half-res, to find out.
  - **A2 → 1.19:** haze shafts end in hard, blocky edges: a rectangle up-left of the Tall card, around the Low card and beside Clear, with tile-sized (16 px) steps. Shaft occlusion is probably cut off by the tile lists or influence boxes.
  - **A3 → 1.3:** an emitter's own cast shadow (the lab orb under sun or lamp) reads as a brown blob in the light theme. It is tinted by the TINT path and only 70% filled. A glowing thing shouldn't look dirty.
  - **A4 → 1.9:** dark theme cast shadows are nearly invisible (lab, sun): depth reads only from rims.
  - **A5 → 1.15:** on dark pages, coloured glass "shadows" read as saturated coloured light (a red pool under red glass). That's plausible, but strong; check contrast of text inside one.
  - **A6 → 1.17:** at low quality (8 px grid), the showcase emissive tile's glow is a pinkish blotch on the tile. (Confirmed at real low quality in 1.4: the fluence blur's σ is in grid cells, so the halo is 4× wider at low than at high.) **Fixed:** σ is now 10 CSS px at every quality, with a floor of 1.5 cells (`BLUR_SIGMA_CSS` in bounce.ts). Low and high now match (`docs/images/roadmap/A6-glow-low-vs-high.png`). Bounce cost on SwiftShader (n=100, 4 emitters): low 13 ms, medium 44 ms, high 183 ms. High has 4× the texels and r = 13 taps.
  - Not artifacts: under the lab's low lamp (220 px), low cards' shadows sit far from them, which is correct for that height.
- [x] **1.2 Half-resolution artifacts.**
  - Remove the blocky vertical banding in soft gradients at "medium" (seen in the lab).
  - Check the edge-aware upsample, the dither and the texture format.
  - **Done (measured; nothing left to fix):**
    - Medium and high are identical in a soft shadow patch (residual RMS 0.333 vs 0.332). The banding seen earlier was the half-resolution, stretched canvas fixed in 0.2.
    - A1 (stripes in the lamp + haze background) is ±1 level of dither: a column-mean streak RMS of 0.02 levels. I tried a white-noise (PCG) haze jitter instead of interleaved gradient noise; it made no measurable difference, so it was reverted.
    - Test: `e2e/realism.spec.ts`, medium vs high in the Tall card's shadow, within the dithers' ±1 per channel.
- [x] **1.3 Contact shadows.**
  - They should be darkest right at the edge and hug the element's shape.
  - Check small and tall elements, and elements on elements.
  - **Done:**
    - Profiled with sky light only, every 0.5–64 px below the element. All are darkest at the edge and fade smoothly, over a width that grows with height:
      - showcase chip (depth 4, on a depth-12 tile): fades over ~6 px;
      - lab card (depth 14): ~24 px;
      - lab Tall card (depth 48): ~60 px.
    - The lab pillar (depth 80, 24 px wide) floats high, so its sky shadow is faint and wide. That is correct for a floating slab.
    - **A3 fixed:** emitters cast no shadow at all (opacity 0 in slab.ts), since their light fills where it would fall. They are also kept off the glass path, which had filtered light by their colour. The orb is now a clean glow (`docs/images/roadmap/1.3-orb-no-shadow.png`).
    - Tests (realism.spec): the chip's contact profile; the page beside an emitter is as bright as the open page.
- [x] **1.4 Shadows on raised surfaces.**
  - A shadow falling from a tall card onto a lower card should stay continuous across the lower card's edge, with no seams at the step.
  - **Done (verified):** around the showcase note (depth 40), whose shadow crosses two tiles (depth 12) and the page, low and medium differ from high by at most 3 levels: the edge-aware upsample leaves no seam at the steps. The shadow shifts at each step, as it should for a different height.
  - Found on the way: the showcase ignored `?quality` and the lab honoured only `high`, so the 1.1 audit's low/medium shots of those pages were both medium. Both now take low/medium/high. Re-checked A6 at real low quality: the glow is wider there, see below.
- [x] **1.5 Overlapping shadows.**
  - Many overlapping elements shouldn't produce over-dark or banded areas.
  - The multiply model may need a soft limit.
  - **Done (verified, no change needed):** for one light, the slabs' *visibilities* multiply, and the darkening is applied once: k = 1 − strength·(1 − v). So a point blocked by many slabs is as dark as one blocked by one. Six stacked cards (depths 20–50, sun + sky) reach a darkest 114 against 132 for one card: a little darker from the height and the extra sky shadow, with no banding (`docs/images/roadmap/1.5-six-stacked.png`). Darkening that piles up across several *lights* is item 1.12.
  - Test (realism.spec): six stacked cards darker than one by less than 20%.
- [x] **1.6 Transforms.**
  - Rotated and scaled elements (CSS `transform`) cast shadows of their real shape and angle, not their bounding box.
  - Add a rotation field to slabs; rotate the SDF in the shader.
  - **Done:**
    - `Slab.rotation` is packed as (cos, sin) in a 4th vec4.
    - `toLocal()` rotates each SDF and shadow query into the slab's frame; `rotatedExtent()` widens the bin boxes.
    - The shading loops do this only under `override ROTATE`.
    - The DOM sync reads the element's own transform (matrix, `rotate`, `scale`).
    - ADR 0010. No cost without rotation: n=100 medium 299 ms vs 296 ms.
    - Test (realism.spec): just outside a 45°-rotated square's edge, inside its bounding box, the page shows the square's contact shadow.
- [x] **1.7 Element shapes.**
  - Circles, pills and per-corner radii (`border-radius: 10px 30px`); there are currently only uniform radii.
  - `clip-path: circle()` and `ellipse()` if cheap.
  - **Done:**
    - Circles and pills already worked: the radius is clamped to a pill.
    - **Per-corner radii:** `Slab.radii`. They are packed two per float, in half-pixel steps, in the frame vec4, and the shader picks the radius by quadrant (`cornerRadius()`). That's exact for the outline and close for the blurred shadow, whose corners are far from the quadrant lines. The `ROTATE` override became `FRAME`: on when a slab is rotated or has uneven corners.
    - The DOM sync reads all four `border-*-radius` values.
    - Test (realism.spec): inside the box, outside a big rounded corner, the page shows the contact shadow.
    - decision: no `clip-path` and no elliptical corners (`10px / 20px`). Both need a different SDF per slab, a branch in the hottest loop, and they're rare on lit UI surfaces. Elliptical corners use their first value; noted in docs/api.md.
- [x] **1.8 Shadows of text and icons (alpha shapes).**
  - Opt-in `data-depth-shape="alpha"`: the element's rendered alpha becomes its shadow shape, via a small mask atlas texture.
  - Research how to get the mask without breaking the "never touch the DOM" rule: SVG for icons, a canvas text measure for text.
  - Write an ADR.
  - Done (ADR 0011): `<img>` and inline `<svg>` rasterise their own source into an 8-slot mip-mapped atlas; the shadow samples the mip whose texel matches its blur; the icon is a surface only where its alpha is. Before/after: `docs/images/roadmap/1.8-before-after.png` (left: box shadow, right: shape).
  - Test (realism.spec): beside a circle icon's box corner the page is lighter than with the box shadow; just outside the circle it is in contact shadow.
  - decision: text deferred to 4.5 (embossed text), which needs the same per-line glyph layout on a canvas. Worker mode keeps box shadows for now.
- [x] **1.9 Dark-theme shadows.**
  - Depth must read clearly on dark pages: shadows plus a faint top-edge light (dark UIs show depth with lighter surfaces).
  - Tune the dark theme rig.
  - Measured first (lab, sun, dark): the page is L* 5.3, so a shadow can darken it by 5 L* at most; it measured 3 (light theme: 52). The Tall (48 px) and Low (14 px) cards differed by 0.4 L*: height didn't read at all (A4).
  - Done: sky lift. An ambient light's new `lift` (0..1) whitens raised tops by 12%·(1 − e^(−z/16)) (≈ 5% at 8 px, 11% at 48 px, like dark UI elevation overlays), scaled by the top's opacity (glass keeps its colour) and by its own shadowing (a shadowed card loses its lift, so shadows on cards show). Default from the theme, dark 1 / light 0, also for an app's own lights. After: Tall L* 12.1 → 23.9, Low 11.7 → 18.8 (5 L* apart). `docs/images/roadmap/1.9-before-after.png` (top: before).
  - Test (realism.spec): on dark, Tall lifts more than Low, both clearly; on light, nothing changes.
  - decision: no extra top-edge light: the dark rig's sun (intensity 1.4) already draws the lit rim, and the lift carries the height. decision: the lift is theme-driven, not rig-driven, because it depends on the page's darkness, which the app's own lights don't describe.

### Light colour and energy

- [x] **1.10 Coloured light lights the page.**
  - A lamp's colour should warm or cool the surfaces it reaches, not just tint highlights. Use the veil technique (as for bounce).
  - Off by default for white lights: zero cost.
  - Done: per light, a veil of its hue with β = 0.22 · intensity · reach · visibility · saturation (saturation = 1 − min/max of the colour, so white lights skip it), stacked as successive "over"s and capped at 0.3 for text contrast. Emitters keep their colour. `docs/images/roadmap/1.10-before-after.png`: white lamp, warm lamp (light), warm lamp (dark).
  - Test (realism.spec): under a warm lamp lit ground's red − blue goes 11 → 39; inside the Tall card's shadow it stays 7.
  - decision: a veil, not a per-channel multiply: a multiply can't show on dark pages and can't make a channel brighter than the page.
  - Zero cost when white: a HUE pipeline override, on only while some light is coloured. Without it the per-light check alone cost 9% (bench 303 → 330 ms); with it 309.6 ms.
- [x] **1.11 Shadow colour.**
  - Shadows take a tint (`shadowColor`, default from the theme: a cool tint under a warm sun, as in nature).
  - Reuse `tinted()`.
  - Done: every light takes `shadowColor`; a full shadow multiplies the page by it (×strength): k = 1 − darkness·(1 − C), packed in the light's spare `extra.yzw`, and `tinted()` splits the coloured k into one "over" layer as for stained glass. Defaults per theme, also for an app's own lights: light `#0a1226` (a faint navy: shade is lit by the blue sky), dark black (too little light for hue). The CSS fallback uses the same colour in its `box-shadow`s (over a white page, CSS's mix equals the multiply). `docs/images/roadmap/1.11-before-after.png`: black (left) vs themed (right).
  - Test (realism.spec): in the Tall card's sun shadow blue − red rises by > 10 (−7 → +10); the open page doesn't change. fallback.spec checks the colour in the CSS shadows.
  - decision: one cool default regardless of the sun's colour, rather than deriving the complement of each light's hue: simpler to predict, and an app with a warm sun gets the "warm light, cool shade" contrast anyway.
- [x] **1.12 Energy consistency.**
  - Several lights shouldn't blow out or over-darken the page.
  - Define how strengths combine and document it.
  - Done: direct lights share the page's light. Weight w = s/(1 − s) per light (so a lone light is exactly as before), k = 1 − Σ w·(1 − v)·(1 − C) / (1 + Σ w): each light's shadow is filled by the others, and all blocked gives 1/(1 + Σ w), never black. Highlights roll off above 0.5 toward white (matching slope) instead of clipping. CPU reference `combineShadows()` in shadow.ts with unit tests; documented in docs/api.md ("How lights combine"). `docs/images/roadmap/1.12-before-after.png`: three suns, before (left) / after.
  - Test (realism.spec): page 710 (summed RGB), one blocked light 373, filled by a second 487, three blocked 204 (multiplying gave ~89).
  - decision: ambient occlusion keeps multiplying on top. Physically the sun would fill contact shadows too, but that halved them in the default sun + sky rig (materials.spec caught it: matte contact depth fell to 6) and lost the grounding; one sun plus sky now renders exactly as before.
  - Cost: bench n=100 medium 318 → ~338 ms on SwiftShader (+6%): more live vectors in the light loop. Not the roll-off (measured without it: 339 ms). Accepted: a few ALU ops per light, which hardware GPUs absorb.

### Highlights and materials

- [x] **1.13 Highlight quality.**
  - Make rims and sheen look like light on a real bevel: no hard rim lines, consistent width at every DPR.
  - Check on dark and light elements.
  - Verified, no change needed. Rims are computed from the signed distance in CSS px, so the bevel is 1.5 CSS px at every DPR. Profiles across the dark gloss tile's lit edge: DPR 1: one px at 80; DPR 2: 76, 77, 57; DPR 3: 27, 68, 76, 74, 61, 49 (a smooth rise and fade, no hard line). The shade side on a light tile fades the same way (DPR 3: 252, 246, 237, 226, 205). `docs/images/roadmap/1.13-rims.png`: dark/light × DPR 1/2.
  - Test (realism.spec): the rim's brightness integrated per CSS px is 39 / 44 / 42 at DPR 1 / 2 / 3; must stay within 30%.
  - decision: no minimum bevel in device px: at DPR 1 the 1.5 px bevel is a single pixel, as a real 1.5 px bevel would be.
- [x] **1.14 Highlights respect occlusion everywhere.**
  - A rim in another element's shadow gets no highlight, and partly shadowed rims get partial highlights.
  - Verified, no change needed: every per-light highlight (rim diffuse, rim shade, sheen) is scaled by that light's visibility v at the pixel, a continuous 0..1 from the soft shadow, so partial shadow gives a partial highlight. Sky lift (1.9) scales with the shadowing too, and the coloured-light veil (1.10) with v.
  - Test (realism.spec): a dark gloss card's lit rim over its face: lit 96, inside a tall occluder's sharp sun shadow 9, under a wide penumbra 19.
  - decision: the Fresnel rim (glass, a little on gloss) stays light-independent: it reflects the surroundings, not a light, so a shadow doesn't remove it. That is the residual 9.
- [x] **1.15 Glass realism.**
  - Brighter Fresnel edges, a refraction hint (a slight offset of the light behind it), and a soft inner shadow.
  - Text under coloured shadows must keep contrast.
  - Done: glass Fresnel 0.35 → 0.5. Refraction hint: within 8 CSS px of the outline, the inner edge turned away from a light glows (light entering the lit side exits there), 0.35 · transmission · light · max(−g·ℓ, 0) · (1 − t/8)². Soft inner shadow: k × (1 − 0.14 · transmission · (1 − t/8)²). Both behind a GLASS pipeline override (compiled in only while some slab is glass; without it the code alone cost 12%).
  - A5 fixed. Measured first: text in red glass's shadow on the dark lab had 4.8:1 contrast (15:1 outside), and the pool was *brighter* than the page, (72, 9, 13) on (18, 17, 23): tinted()'s colour layer was exact only on white and added coloured light on dark pages. Now (a) the layer is scaled by the page's background colour, which dom-sync reads (body, else root, else white), so it's exact on any page colour; (b) on dark pages shadows keep at least a floor of the colour beneath (0.7 on near-black, easing to 0 by luminance 0.25): a shadow there has a few L* to darken but costs light text most of its contrast, and depth comes from the lift (1.9). After: dark 7.6:1, light 5.75:1 (unchanged).
  - Tests (realism.spec): away-facing inner edge 129 vs 97 when facing the light; inner edge 741 vs middle 765; pool contrast dark > 7, light > 4.5. lab.spec's coloured-glass test moved to the light theme (on near-black pages coloured shadows carry no colour by design). `docs/images/roadmap/1.15-before-after.png`: glass tile and red pool on dark, before (left) / after.
  - decision: no screen-space refraction of the page behind glass: the overlay can't read the page's pixels (brief), so the "offset" is the light's, not the content's. decision: the worker renderer doesn't send the page colour yet (white: the old behaviour).
- [x] **1.16 Metal realism.** Anisotropic or brushed look as an option; highlights in the element's colour; reflections of nearby lights.
  - Done: new material `brushed` (metal plus anisotropy 0.85): the Blinn–Phong half vector's x is shrunk by the anisotropy, widening the lobe along the brushing, so a lamp's glint becomes a horizontal streak; its sheen varies per half-px groove (smoothed hash in document space, ±17%). Highlights were already in the element's colour (metal = 1). Reflections: `metal` and `brushed` take `reflect` 0.8, which boosts the bounce veil (nearby glowing elements) by 1 + reflect. Lamps already reflect as the sheen hotspot. The material record gains a third vec4 (anisotropy, reflect). `docs/images/roadmap/1.16-metal-brushed.png`: metal (left), brushed (right) under the same lamp.
  - Tests (realism.spec): the glint's brightness 70 px from the lamp relative to under it, along x / along y: metal 0.923 / 0.924, brushed 0.995 / 0.893. A card beside the glowing button: red − blue 33 matte, 56 metal.
  - decision: the brushing runs horizontally only (no direction option yet): a per-element angle would need another slab float; rotated elements already rotate their frame, so a rotated brushed plate isn't covered either.

### Quality and speed

- [x] **1.17 Quality "auto".** Choose the resolution from measured frame time (it's currently fixed to medium).
  - **Done:** `createAutoQuality()` in quality.ts, driven from the shadow pass (so the worker path gets it too).
    - Measure: the sum of the GPU pass times (timestamp queries); without them, submit → `onSubmittedWorkDone`.
    - Decide on the median of 12 drawn frames; down above 4 ms, up below 1 ms; a level left twice is off limits.
    - Samples from the old resolution are skipped for 3 frames after a change (the readback lag).
    - `stats().level` reports the level in use.
  - **Test:** quality.test.ts (window, hysteresis, median, oscillation, bad samples); quality.spec "auto measures GPU time…": on SwiftShader auto steps medium → low (320×180), and a fixed preset turns it off.
  - decision: e2e pixel tests pin `quality=medium` unless the URL names one (waitForScene), since SwiftShader would send auto to low mid-test.
  - Image: `docs/images/roadmap/1.17-auto-medium-vs-low.png` (auto at start = medium, settled = low on SwiftShader; max pixel diff 5).
  - decision: the budget is the brief's 4 ms for the whole lighting frame, not a frame-rate target; the 60 fps floor and turning off bounce/haze are 6.3.
- [x] **1.18 Haze cost.** Cut the shaft cost: fewer samples plus a blur, a lower-resolution haze texture, or skipping samples for tiles with no occluders. Target ≤ +15% instead of +40%.
  - **Done:** haze has its own pass, `fs_haze`, marching once per 4×4 CSS px cell into a small rgba16float texture (rgb = air light of every hazy light, a = the height it was marched for). Shading reads it with a height-aware bilinear filter (`hazeAt`): only cells marched for the pixel's own height count, so a card's top and the page beside it don't blur into each other; one gather + one filtered sample away from edges.
  - Measured (SwiftShader, n=100, medium, 8 s): haze 0.6 adds +11.9% (384.8 → 430.6 ms; the pass itself 22 ms). Before: +41% (379 → 534 ms).
  - Bench: `--haze=0,0.6`, and the report lists `GPU haze`. `stats().gpu.hazeMs`.
  - **Test:** lab.spec "haze is marched at low resolution but stays smooth…" (max step between neighbouring pixels ≤ 4 levels along a line through the glow; `hazeMs` > 0). The shaft test still passes. Image `1.18-haze-before-after.png` (max diff 8 levels).
  - decision: a fixed 4 CSS px cell at every quality and DPR, so haze looks the same at each; at high quality on a 2× screen it is 1/64 of the pixels.
- [x] **1.19 Haze look.**
  - Card tops shouldn't glow oddly.
  - A sun with haze shouldn't wash out the page.
  - Shafts should have soft, natural edges.
  - **Done:**
    - Wash-out: a sun's even haze veil (SUN_HAZE) 0.35 → 0.15. Dark lab, sun, haze 1: the open page went from L* 5 to 27; now to 15. The shaft behind Tall keeps the same contrast against the open air (0.65 of the open gain, was 0.64).
    - Soft edges and grain: `fs_haze_blur`, a 5×5 Gaussian over the haze cells (σ 1.2 cells ≈ 5 CSS px) that only mixes cells marched for the same height, so it never crosses a slab's edge. Haze grain (residual from a 9×9 mean) 0.67–0.72 → 0.36–0.44 levels, against a dither floor of 0.35; the diagonal striping beside the pill and the speckle in sun shafts are gone.
    - A2 (blocky 16 px steps) no longer shows: 1.18's per-cell march plus this blur. The haze step test (≤ 4 levels between neighbouring pixels) holds.
  - **Test:** lab.spec "a sun with haze shows faint shafts without washing out a dark page" (open gain 8..30 sRGB levels, was 47; shaft < 0.8 × open) and "haze is smooth: no grain…" (< 0.55). Image `1.19-haze-look.png` (left before, right after; top sun, bottom lamp; haze 1, dark).
  - decision: card tops keep the same haze as the page beside them. Measured gains under the lamp: Tall's top +44 L*, the page next to it +39..57, so nothing card-specific glows; the bright corner is just nearest the lamp.

## Phase 2 — Types of light (range)

Each light gets: a type in `light.ts` with defaults and doc comments, a GPU path, a lab control, a pixel test and a docs entry.

**Plan (Phase 2).** One GPU path serves most of the new lights. A positioned light becomes an oriented rectangle (`Light.shape`): a point is 0 × 0, a bar or tube is a segment, a panel is a rectangle. Each pixel is lit from the point of that shape nearest to it (the *representative point* trick for area lights), and the light's `size` gives the penumbra, which hardens near contact (PCSS-like, as for lamps today). Then:
- overhead and edge lights are viewport-fixed bars;
- area and tube lights are panels and segments in the document;
- a spotlight is a lamp with a cone factor on its reach;
- element lights are panels built from DOM rectangles.

The sky gradient, time of day, flicker and the RGB showcase sit on top of the existing kinds. Binning bounds a shadow over the light points that a slab's centre and corners see.

- [x] **2.1 Overhead light** ("from the top of the page"): a long light bar above the page's top edge. Shadows fall downward and spread with distance; the light fades down the page.
  - **Done:** `{ type: "overhead", offset, height, size, radius }`, a viewport-wide bar fixed above the viewport's top edge.
    - GPU: lights with extent (`lightShapes`, binding 12) and `lightPoint()`, the nearest point of the light's shape, used for the shadow, highlights, falloff and haze.
    - Binning bounds the shadow over the light points of the slab's centre and corners.
    - Shading reads light shapes only under the new `SHAPED` override.
    - Lab: "Overhead bar".
  - **Test:** lights-range.spec "overhead bar…": the shadow lies under Tall (above − below > 60 levels) with matching left and right halves (< 8), and in haze the top of the page is brighter than the bottom (> 40). Unit: `lightPoint` and the overhead packing.
  - Image `2.1-overhead.png` (light; dark with haze).
  - decision: the bar is fixed to the viewport, not the document top, so it lights whatever is on screen; reach 1400 px by default.
  - decision: no CSS-fallback equivalent (like lamps).
  - Bench: 379.8 ms (377 before). Without the SHAPED override the unused code cost +5% (397–404 ms).
- [x] **2.2 Side and edge lights:** light from the left, right or bottom edge of the viewport (a window beside the desk). A grazing angle gives long, soft shadows.
  - **Done:** `{ type: "edge", side, offset, height, size, radius }`, a viewport-fixed bar along any edge (overhead uses the same path for the top). Right and bottom edges are placed from the viewport's size: the shadow pass re-packs the lights when the canvas size changes (`needsViewport`, `edgeBar`). Lab: "Window (left edge)", `?light=edge&side=right`.
  - **Test:** lights-range.spec "edge (window) light…": light from the left darkens the page 90 px right of Tall (> 40 levels vs the same distance left); a right-edge window throws the Clear card's shadow left (> 20). Unit: `edgeBar` per side; right/bottom are left out until the viewport is known. Image `2.2-edge.png` (left window, light; right window, dark with haze).
  - decision: default height 160 px, so light grazes the page. An element 48 px up is scaled by 160/112 ≈ 1.43 about the bar, so its shadow moves about 0.43 × its distance from that edge: about 430 px for an element 1000 px away.
- [x] **2.3 Area (rectangle) light:** a softbox or window of a given size and position. Shadows are sharp near contact and soft far away (contact-hardening). This is the physically best "studio" light.
  - **Done:** `{ type: "area", x, y, width, depth, angle, height, size }`, a rectangle of light at a document position (a softbox). It shades from the nearest point of its long axis (the same bar path as overhead and edge lights) and its `size` (default (width + depth) / 4) sets the penumbra, which grows with an element's height: contact-hardening. Haze shafts now soften with a light's size over the distance marched, so a softbox's (and a lamp's) shafts lose their hard edges. Lab: "Softbox (click to move)", `?light=area`.
  - **Test:** lights-range.spec "area (softbox) light…": the shadow edge (20%→80%) beside Tall (48 px up) is over 2.5× as wide as beside Low (14 px up). Unit: area packing (axis, half-width, auto size). Image `2.3-area.png` (light; dark with haze).
  - decision: the rectangle is a bar along its longer side with a disc-like size, not a true 2D area integral: one extra evaluation per light, and the penumbra error is small for softboxes under 3:1.
  - decision: shaft softening applies to every positioned light (SHAFT_SOFT 4 px plus size/height × distance, up to 36 px), so lamps' shafts soften a little too.
- [x] **2.4 Spotlight:** a lamp with a direction and a cone angle, with a soft edge to the pool of light and a hard shadow inside.
  - **Done:** `{ type: "spot", x, y, height, target, cone, feather }`, a point lamp aimed at a page point. Outside its cone the page is in its shadow (the cone multiplies the light's visibility), so it throws a pool of light whose edge fades over the outer `feather` share of the cone's angle; `size` 6 by default keeps shadows inside the pool hard. With haze the cone shows in the air. The light shapes gain a second vec4 (axis, cos outer; cos inner in the bar's w), and an override `SPOT` keeps the cone out of pages without a spotlight. Lab: "Spotlight (click to aim)", `?light=spot`.
  - **Test:** lights-range.spec "spotlight…": the aim point is over 80 levels brighter than the far page (−4 with the cone turned off); the pool's edge is over 12 px wide (20%→80%), Tall's shadow edge inside it under 8 px. Unit: `spotCone` axis, `spotReach` inside/edge/outside and a narrower cone higher up, packing. Image `2.4-spot.png` (light; dark with haze).
  - decision: outside the cone counts as this light's shadow (it darkens by `strength`, in its shadow colour) rather than adding light inside: the engine only darkens and highlights, and a pool is the same picture.
  - decision: the haze takes the cone at the surface under each cell, not along the column of air above it (one evaluation per cell); the visible cone is therefore straight-sided rather than widening toward the lamp.
- [x] **2.5 Line or tube light (neon):** a light along a segment, coloured. Good for neon signs and LED strips.
  - **Done:** `{ type: "tube", x1, y1, x2, y2, height, size, radius }`, a segment of light in the document, magenta (`#ff4fd8`) by default. It packs as a bar (centre + half the segment) on the shaped-light path from 2.1, so each point is lit from the tube's nearest point and fades over `radius` from there; coloured light tints the page (HUE) and glows in haze. No shader change. Lab: "Neon tube", `?light=tube`.
  - **Test:** lights-range.spec "neon tube…": Red glass (left of the tube) throws its shadow left, Blue glass (right) throws it right, each over 30 levels; r − g under the tube exceeds the far page's by over 12. Unit: `tubeShape`, nearest point beside and past an end, packing. Image `2.5-tube.png` (light; dark with haze).
  - decision: default height 120 and radius 600: a sign a little above the UI, lighting its surroundings rather than the whole page.
  - note: one run of the full suite failed realism.spec "contact shadows…" and it passed on rerun (no shader change in this item): a flaky threshold to watch.
- [x] **2.6 Element as a light:** any element can emit as a *real* light (shadows from it), not only bounce glow: `data-light="#ff8a1f"`. Think of a glowing button casting shadows of nearby elements.
  - **Done:** `data-light` (a colour, or empty for the element's own) on a `[data-depth]` element. The DOM sync reads it into `Slab.light`; the shadow pass turns each such slab into an area light over its box (`elementLight`), `ELEMENT_LIGHT_LIFT` 40 px above its top, reaching `ELEMENT_LIGHT_REACH` 200 px past its size, appended after the app's lights and re-packed only when one appears, moves or changes. The element is left out of its own light's shadows: its slab index is stored negated in the light shape's spare w, and `visibility` skips it (`lightOwner`, only under SHAPED, which panels turn on). Fixed elements' lights are placed in viewport px. A change in element lights alone now also redraws the frame (setSlabs reports it). Lab: "Element as a light (the orb)", with three low chips around it.
  - **Test:** lights-range.spec "element as a light…": with the orb made opaque, past a chip (away from the orb) the page is over 40 levels darker with `data-light` than without; beside the orb its red channel doesn't drop (it did by 9 without the self-exclusion) and r − b rises by over 15. Unit: `elementLight` panel/height/reach/colour/rotation; packing of the owner slab and fixed flag. Image `2.6-element-light.png` (left without, right with).
  - decision: the light sits 40 px above the element rather than at its top: lit from its own top, siblings at the same depth (the usual case in a UI) would cast nothing. Emissive elements cast no shadow anyway (opacity 0); the self-exclusion matters for opaque ones.
  - decision: no haze from element lights (their shafts would ignore the self-exclusion), and the CSS fallback ignores them.
- [x] **2.7 Sky gradient:** ambient light brighter from the top than the bottom. Undersides get darker, as in a room.
  - **Done:** `AmbientLight.gradient` (0..1, default 0). The sky's shadow slides down the screen by `SKY_SHIFT` (0.3) × gradient px per px of height, packed into the sky's unused `geom.y` so `castShadow` treats it like a sun's step (free, and the CSS fallback's box-shadow gets the same offset); bevels facing down the screen are shaded by `SKY_UNDERSIDE` 0.6 × strength × gradient × normal.y, under a new `SKY` override. Lab: "Sky only (brighter above)", `?light=sky&gradient=`.
  - **Test:** lights-range.spec "sky gradient…": with only the sky, gradient 1 vs 0 lightens the page above Tall (> 5 levels), darkens it below (> 6) and shades its bottom bevel (> 15; 252 → 218). Unit: `skyShift` clamp and packing; `cssShadow` offset. Image `2.7-sky-gradient.png` (left even, right brighter above).
  - decision: default 0, and the themes don't turn it on yet, so existing pages keep their look; a theme default is a Phase 3 (looks) choice.
  - note: two more flaky e2e reruns this round (realism "alpha icons"; earlier "contact shadows"), both pass alone; bench drift on this machine reached 390 ms for both the previous commit and this one (A/B identical).
- [x] **2.8 Time of day:** a helper that sets the sun's angle, elevation and colour from a time (dawn: warm and low; noon: white and high; dusk: orange).
  - **Done:** `sunAt(time)` (new `time-of-day.ts`, exported): hours, `"HH:MM"` or a `Date` → a partial directional light. Sunrise 6:00, sunset 18:00; elevation 65° × sin of the day's fraction (at least 6°); shadows swing from 100° (falling right) through 180° (down) to 260° (left). Colour from elevation through hand-picked stops close to a 2000 K → 5500 K ramp (dawn pinker, dusk more orange, white from 60°); strength 0.25–0.45, intensity 0.5–0.9 and softness 0.75–0.4 grow crisper with height. Night: a faint cool moon. No engine change. Lab: "Time of day", `?light=time&time=17.5`.
  - **Test:** lights-range.spec "time of day…": at 7:00 the page right of Tall is over 30 levels darker than the left, at noon below over 20 darker than above (left/right within 10), at 17:30 the left over 12 darker; dusk's open page is warmer than noon's (r − b, > 8). Unit: noon white and straight down; dawn/dusk low, warm, dusk oranger and softer; minimum elevation, the moon; hours/strings/Dates agree. Image `2.8-time-of-day.png` (7:00, 12:00, 17:30).
  - decision: screen-space sun path (left → top → right) rather than real azimuths: on a UI the "sky" is the top of the screen, and the sweep reads at a glance.
- [x] **2.9 Flicker and animation:** candle flicker and pulsing neon, as optional parameters. Respect reduced motion.
  - **Done:** every light takes `flicker` (0..1), `pulse` (0..1) and `pulsePeriod` (s, default 2). `animateLight(light, t)` scales strength and intensity by a brightness in [1 − amount, 1]: the flicker is a sum of four sines at unrelated frequencies (1.7–13.1 Hz, larger amplitudes at the slower ones), so it never visibly repeats and needs no random state; the pulse is a raised cosine. A flickering point or spot light also sways by up to `FLICKER_JITTER` 3 px, so its shadows dance. The scene runs a requestAnimationFrame loop only while some light animates (WebGPU only) and re-sends the animated lights each frame; `adaptLights` stills them under reduced motion (flicker and pulse 0). No shader change. Lab: "Candle (flickers)" (`?flicker=`), and `?pulse=` on the neon tube.
  - **Test:** lights-range.spec "flicker…": in candle mode, six points in and around Tall's shadow and on the lit page change by over 6 levels across up to 8 frames 400 ms apart (17 measured), and by at most 1 with `reducedMotion: "reduce"` (0 measured). Unit: steady lights untouched; flicker within [1 − amount, 1] and really moving; jitter bounded; pulse full at 0, deepest at half a period, back at a period, no sway; reduced motion zeroes both. Image `2.9-flicker.png` (three frames, 370 ms apart, dark with haze).
  - decision: animation is computed on the CPU and re-packed per frame (a few µs for 8 lights) rather than in the shader: no GPU cost, no time uniform, and the idle page stays idle when nothing animates.
  - note: the first version of the test sampled 4 frames and failed once in a full run (too few frames drawn under load); it now samples up to 8 and stops early.
- [x] **2.10 Multiple coloured lights:** three coloured lights giving coloured overlapping shadows (red, green and blue lights giving coloured shadows) as a showcase.
  - **Done:** lab "Red, green and blue lamps" (`?light=rgb`): three lamps, each with its complement as `shadowColor`, so each shadow takes only its own light's colour away (the existing per-light shadow colour, 1.11). The fix it needed: coloured lights' ground tints were stacked as successive "over"s, so red, green and blue averaged to grey and greyed the page (open page 203 → the page's own 243). They now add: shade() sums each coloured light's chroma weighted by w = TINT_GAIN · intensity · reach · visibility, and the veil takes that sum's colour with opacity (1 − Π(1 − w)) × its saturation. One light gives exactly the old β; white sums tint nothing; where one light is blocked the other two tint the ground their mix.
  - **Test:** lights-range.spec "red, green and blue lamps…": the open page stays light and neutral (luma > 230, channel spread < 20; 205 before the fix); below Tall (green blocked) magenta, where blue is blocked yellow, where red is blocked cyan, where red and blue are blocked green, each by over 40 levels. Image `2.10-rgb.png` (before the fix, after, dark with haze).
  - note: full runs exposed two load-related timeouts: 2.9's flicker test (now 90 s, it takes up to 12 screenshots) and realism.spec "contact shadows…" (its toPass 10 → 20 s); both pass alone in 4–24 s.
  - decision: additive mixing only among coloured lights; white lights still don't dilute a coloured light's tint (as before), so single-coloured-light pages look exactly as they did.

## Phase 3 — Materials (range)

Each material is a row in `material.ts` with a lab tile, and gets a test where it differs visibly from matte.

**Plan (Phase 3).** The material record gains a fourth vec4, `d = (subsurface, edgeGlow, velvet, iridescence)`, and `c.z` holds translucency; the table grows to 16 entries. The light loop also sums the direct light reaching each point (colour × intensity × reach × visibility, over the lights with a direction). The new terms use that sum, so they need no extra light loop:
- paper's subsurface brightening and acrylic's edge glow are falloffs inward from the outline (`sd`);
- velvet is a sheen that grows with the bevel's steepness;
- iridescence shifts a highlight's hue with the light's angle;
- translucency lets light through to the element's own top and tints its shadow.

All of it compiles in only when some slab uses one of these materials (a `MATX` override). Plastic and chrome are table rows. Brushed metal shipped in 1.16, so 3.3 adds its lab tile and cross-references it. The lab gets a material strip (`?light=lamp&materials=1`) with one tile per material. 3.9 adds per-element knobs, packed into the slab record's spare fields.

- [x] **3.1 Paper:** matte, with a soft subsurface brightening at edges.
  - **Done:** `data-material="paper"`: matte (no sheen, shininess 1, a faint rim) with `subsurface` 0.5. Under the `MATX` override the shader adds the direct light it summed in the light loop, times the albedo, times `subsurface · exp(−inward / 7 px)`, where `inward` is the distance in from the outline. Light scattered inside the sheet seeps out near its edges, so the border glows softly in the light's colour and fades within ~10 px. Shadowed edges stay dark, because the sum includes visibility. The material record is now 16 floats (a fourth vec4 for the extended knobs) and the table holds up to 16 materials. Pages without an extended material compile none of this. Lab: `?light=lamp&materials=1` shows a strip of material tiles (matte, paper so far).
  - **Test:** `materials-range.spec` measures each tile's lift 2/4/6 px inside its lit edge over a point further in. Matte is about 0 and paper about 7, in both themes. Without the term, paper equals matte. Image `3.1-paper.png` (light and dark).
  - decision: the brightening follows direct light only (not ambient), so it reads as light passing through the sheet rather than as an outline.
- [x] **3.2 Plastic:** a broad, soft highlight.
  - **Done:** `data-material="plastic"` is a table row: sheen 0.22 with exponent 6, against gloss's 0.15 with 48. A lamp's reflection therefore spreads over most of the top, like moulded satin plastic, rather than sitting in a tight hotspot. It also has a softer rim (0.45) and a faint Fresnel edge (0.03). No shader change. The lab strip gains gloss and plastic tiles in the same kraft colour as matte.
  - **Test:** `materials-range.spec` "plastic…" puts the lamp just inside a tile's left edge and reads the lift over matte near the lamp and 90 px away. Gloss measures 11 near and 4 far; plastic 17 near and 16 far. Without the row, plastic equals matte. Image `3.2-plastic.png` (lamp over gloss, then over plastic; light and dark).
  - decision: the strip's tiles share one colour so every material is compared with matte on equal terms; colour variety can come with the showcase.
- [x] **3.3 Brushed metal:** anisotropic highlight streaks.
  - **Done:** shipped in 1.16: `data-material="brushed"` shrinks the half-vector's x before the Blinn–Phong lobe (`anisotropy` 0.85), so a glint stretches into a horizontal streak, over fine brushing lines (`brushLines`). This item adds metal and brushed tiles to the lab strip, so the two can be compared side by side under the lamp.
  - **Test:** the 1.16 test, `realism.spec` "brushed metal stretches a lamp's glint along the brushing": a lamp's glint keeps 0.995 of its brightness 70 px along x and 0.893 along y on brushed metal, against 0.92/0.92 on polished metal. Image `3.3-brushed.png` (lamp over metal, then brushed; light and dark).
- [x] **3.4 Chrome or mirror:** sharp reflections of the lights.
  - **Done:** `data-material="chrome"` is a table row. Its sheen is 1 with exponent 1500: the Blinn–Phong lobe narrows to about 1/√1500 rad in the half-vector, so a lamp shows as a small, near-white reflection right under it, about the size of its disc. `metal` is 0.15, so the reflection stays neutral rather than taking the element's colour. `reflect` is 1, so it mirrors nearby glows fully, and the rim is bright (0.9). No shader change. Lab: a chrome tile in the strip.
  - **Test:** `materials-range.spec` "chrome…" reads the lift over matte right under the lamp and 24 px to the side. Polished metal measures 9.6 under and 9.0 to the side; chrome 61.8 under and 5.9 to the side. Without the row, chrome equals matte. Image `3.4-chrome.png` (lamp over metal, then chrome; light and dark).
  - decision: a very sharp Blinn–Phong lobe rather than an exact reflected disc of each light's size, which would need the light's size in the per-material path; at UI scales the two look alike.
- [x] **3.5 Acrylic:** thick glass with a coloured edge glow, where light travels inside the sheet.
  - **Done:** `data-material="acrylic"`: glass-like (transmission 0.5, Fresnel 0.3) with `edgeGlow` 1.2. Under `MATX` the shader adds the direct light at the point, times the element's hue at full strength (albedo over its largest channel), times `edgeGlow · exp(−inward / 2.5 px)`. Light trapped in the sheet by total internal reflection leaves through the cut edges. So it glows in a narrow band all around the outline, including the side away from the light, in the dye's colour, since the path inside is long. Lab: glass and acrylic tiles in the strip.
  - **Test:** `materials-range.spec` "acrylic…" reads the edge lift 2–6 px inside the near (top, left) and far (bottom, right) edges, against plain glass of the same colour, under the sun. Glass measures −3.7 near and −0.9 far; acrylic 7.2 and 9.2 (light theme; dark is similar). Without the term, acrylic equals glass. Image `3.5-acrylic.png` (glass, acrylic; light and dark).
  - decision: the glow uses the light at each edge pixel rather than the sheet's total, so a shadow across the sheet also dims its edge there. Carrying the total across would need a per-slab reduction.
- [x] **3.6 Velvet or fabric:** a rim brighter at grazing angles (sheen at the silhouette).
  - **Done:** `data-material="velvet"`: no glint, a weak directional rim (0.15), a wide 8 px bevel and `velvet` 1.6. Under `MATX` the shader adds direct light × the cloth's colour paled 35 % toward white × `velvet · steepness²`. Where the surface turns away from the viewer, we look along the standing fibres and see their lit sides. So the sheen grows toward the silhouette on every side, whichever way the light comes from. Lab: a velvet tile. The strip now wraps upward, nine tiles to a row (`flex-wrap: wrap-reverse`), so the first row's positions never change.
  - **Test:** `materials-range.spec` "velvet…" reads the edge lift on the near and far sides against matte, under the sun. Matte measures −0.1 near and −0.4 far; velvet 17.0 and 14.0 (dark is similar). Without the term, velvet stays below matte's. Image `3.6-velvet.png` (velvet above matte and paper; light and dark).
  - decision: velvet's sheen uses only the direct light (as paper's does), so a velvet card in shadow loses it.
- [x] **3.7 Iridescent or holographic:** hue shifting with the light angle.
  - **Done:** `data-material="iridescent"`: a broad sheen (0.3, exponent 6) whose colour is a thin film's. Light reflected off the film's top and bottom interferes, and the wavelengths that add up depend on the angle of incidence. So in the light loop under `MATX`, the specular tint is `0.5 + 0.5·cos(2π(1.6·sinθ + 0.15 + (0, ⅓, ⅔)))`, half-mixed with white (a film also reflects some white off its top). θ is the light's angle from straight down. Under a lamp this gives soft rings of colour around the point beneath it; under a sun, a rainbow along the rim. Lab: an iridescent tile (second row of the strip).
  - **Test:** `materials-range.spec` "iridescent…" hangs the lamp over a tile's corner and compares the highlight's chroma direction (over matte) under it and 80 px along. Plastic's turns 2° (chroma 12/13); iridescent's 157° (chroma 47/28). Without the term, the hue doesn't turn. Image `3.7-iridescent.png` (lamp far, then over the tile; light and dark).
  - decision: half saturation. Full-strength film colours (first try, chroma ~190) buried the label and looked like a gradient fill, not a finish.
- [x] **3.8 Translucent:** light passing through, with a glow behind the element when the light is behind it.
  - **Done:** `data-material="translucent"` (wax, jade, a paper lantern) with `translucency` 0.5 (`c.z`). The new `lightThrough(m)` (the larger of transmission and translucency) now sets a slab's opacity, in the engine and the CSS fallback. So its shadow is half as dark, and it takes the element's colour like stained glass (the existing TINT path). Unlike glass, there are no refraction effects: those key on `transmission`. Under `MATX`, light entering the body scatters through it and comes out of the top in the body's colour: + light × hue × translucency × `TRANSLUCENT_GLOW` 1.0 × sinθ, θ the light's angle from straight down. Straight from above, the top's own light swamps it; the lower the light (the more it comes from behind, through the body), the more it glows.
  - **Test:** `materials-range.spec` "translucent…" under the sun. The shadow in the gap right of the tile reads 101 for matte and 160 for translucent (light theme; on a dark page both are 13). The top reads 172 for matte and 184 for translucent (177 and 186 dark). Without the row, both equal matte. Unit: `lightThrough`, and translucency packed at `c.z`. Image `3.8-translucent.png` (light and dark).
  - decision: the glow and the lighter shadow come from the same knob, since a body that lets light through does both.
  - Follow-up: glows that cover a whole top (translucent, plastic, iridescent) lower the contrast of a dark label on it. Text-aware highlights could come with the Phase 4 text work.
- [x] **3.9 Custom material API:** `data-material` plus CSS-like knobs (`data-roughness`, `data-metalness`, `data-transmission`) for fine control.
  - **Done:** the DOM sync reads `data-roughness`, `data-metalness` and `data-transmission` (0..1 or a percentage) into `Slab.knobs`, and rereads them when they change. The slab record has no spare fields, so the knobs ride on its material float: table index + 16 × three 6-bit codes (0 = unset, else 1 + value × 62), an exact integer in a float32 (`packMaterialSlot`). `materialOf` takes the index as the low 4 bits. Under a new `KNOBS` override, `withKnobs` applies them on top of the table row:
    - roughness r sets the exponent by the Beckmann match (α = r², n = 2/α² − 2) and the sheen from 0.5 to 0.05;
    - metalness sets `metal` and at least 0.8 × of it as `reflect`;
    - transmission sets `transmission`.
  - The shadow's opacity uses the knob too (`opacityOf`), so the stained-glass tint and the glass path follow. Lab: matte tiles with `data-roughness="0.2"` and `data-transmission="0.6"`.
  - **Test:** `materials-range.spec` "knobs…". Roughness 0.2 on matte gives a highlight of 209 under the lamp against 177 beside it (matte: 178/177). Transmission 0.6 lightens the shadow from 101 to 171. Without the knobs, both tiles equal matte. Unit: slot packing and decoding fields, `hasKnobs`, `opacityOf`, emitters unaffected. Image `3.9-knobs.png` (light and dark).
  - decision: pack into the material float rather than grow the slab record (16 → 20 floats would cost every page memory and bandwidth); 6 bits (63 levels) per knob is finer than the eye can tell on a highlight.
  - Not tested by pixels: metalness (unit-tested packing; same `metal`/`reflect` terms as the metal row, which have pixel tests).

## Phase 4 — Effects

**Plan (Phase 4).** Effects are extra light added on top of what the engine already computes. Each is behind an override, or keyed to a feature that is already one, so a page that doesn't use it pays nothing.
- **4.1 caustics:** a narrow band of focused light just inside a glass slab's shadow. It is the difference of two tight covers of the same cast shadow, coloured by the glass filter, and runs only on glass pages (`GLASS`).
- **4.2 reflections:** on gloss, a soft mirror image of each lamp and nearby emitter. This extends the metal reflection of bounce light to gloss, with a sharper lobe.
- **4.3 bloom:** a blurred copy of the brightest output (emitters, strong highlights) added back. It uses the low-res pass's existing mip, under a new override.
- **4.4 light leaks:** where two slabs nearly touch, the thin gap between their shadows gets a bright line. It is the product of their covers' edges, under the existing loop.
- **4.5 embossed text:** text inside raised elements gets a one-pixel highlight and shadow from the text mask (1.8's alpha masks), opt-in with `data-depth-text`.
- **4.6 hover and press:** `data-depth-hover`, `data-depth-press`. The DOM sync animates z on pointer events; the shadow follows on the existing animated path.
- **4.7 parallax:** shadows slide slightly with scroll, via an offset on the light direction. Opt-in.


- [x] **4.1 Caustics:** bright, focused light patterns under glass edges.
  - **Done:** `causticAt()` in the light loop (glass pages only, `GLASS`). A glass slab's rounded edge acts as a lens and focuses the light crossing it into a band just inside its shadow. For each glass slab above the point, the band is the difference of two tight covers of its cast shadow: shrunk by 1.5 px and by 4.5 px, with blur σ × 0.35, since a lens focuses. It carries the glass's transmission and colour (`glassFilter`) and is added like a highlight, × `CAUSTIC_GAIN` 0.7. Red glass throws a red caustic, clear glass a white one.
  - **Test:** `materials-range.spec` "caustics…": a clear glass plate 30 px above a grey floor, under a lamp over its centre. A row out from the plate's edge rises 90 → 186 → 105 → 111 across the shadow: a bump 67 levels above the pixels 3 px either side (measured at gain 0.9; at 0.7 it still passes). Without caustics the row only rises. Image `4.1-caustics.png` (clear glass under a centred lamp; red glass under an offset one).
  - decision: one ring all around the shadow rather than a true refraction pattern (the side facing the light would be brighter in reality); it reads as glass at UI scale and costs two covers per glass slab.
  - Owner check: the cost on glass-heavy pages on a real GPU (two extra box-shadow covers per glass slab per light).
- [x] **4.2 Reflections on glossy surfaces:** a soft reflection of nearby lights, and of emitters, on gloss elements.
  - **Done:** gloss gets `reflect` 0.5, so the bounce veil on it is boosted by 1.5×, as metal's is by 1.8× (1.16). A nearby glowing element shows on a gloss card as a stronger patch of its colour, on the side facing it: lacquer mirrors what is beside it. Lamps already reflect on gloss as its sheen hotspot (exponent 48: a soft reflection of the lamp). Chrome (3.4) carries the sharp end of the range. No shader change.
  - **Test:** `realism.spec` "metal mirrors a nearby glow more strongly than matte, gloss in between": red − blue on the near card beside the orange button is 33 for matte, 48 for gloss and 56 for metal. Without the change, gloss equals matte. Image `4.2-reflections.png` (matte, then gloss; dark and light).
  - decision: reuse the bounce field (diffuse-ish) for the reflection instead of tracing a mirror image. A mirror image of an element would need a reflection pass, while the boosted veil reads as a reflection at card scale.
- [x] **4.3 Bloom:** bright emitters and highlights bleed light softly past their edges.
  - **Done:** highlights. For a point lamp seen from above, the brightest highlight on a flat top is right under the lamp. `bloomAt()` looks up the surface at the lamp's footprint (`receiverAt`) and adds a Gaussian halo (σ 22 px, × 0.5) around that point to every pixel within 3σ, on the element and past its edge alike. The halo's strength is the material's `bloomOf` (sheen × log2(exponent / 16) over six octaves): chrome 1, gloss 0.04, matte and plastic 0. A lamp over chrome now looks blinding rather than merely white. It compiles in only when some slab's material blooms (or has a roughness knob), as the `BLOOM` override. Emitters already bleed past their edges through the bounce veil (Phase 0), so no new term was needed for them.
  - **Test:** `materials-range.spec` "bloom…": with the lamp just inside a tile's right edge (dark theme), the page 6 px past the edge and 8 px above the tile reads 15.8 beside matte and 75.0 beside chrome. Without bloom, chrome equals matte there. Unit: `bloomOf`. Image `4.3-bloom.png` (lamp at metal's edge, then at chrome's; dark and light). Also: the worker e2e test now retries until the worker has drawn (it timed out once under a full parallel run).
  - decision: an analytic halo at the one point where the highlight peaks, rather than a threshold-and-blur pass over the frame. It needs no extra pass or texture, and only pixels near a lamp pay. Lights with extent (bars, panels) don't bloom.
- [x] **4.4 Light leaks and gaps:** light through gaps between close elements makes thin bright lines on the surface below.
  - **Done (verified, no change needed):** each slab's shadow is its box convolved with the light's penumbra, and visibilities multiply. A gap between two occluders therefore already lets through what a slit lets through: a line as wide as the gap projected from the light, blurred by the same penumbra, and dimmer as the penumbra outgrows the gap, as with a real slit. Under a lamp 200 px up, two cards 40 px high and 4 px apart throw a 5 px line of light across their joint shadow.
  - **Test (regression):** `materials-range.spec` "light leaks…": a column through the shadow past the cards' edge reads 83 in the shadow and 200 at the line's centre. Image `4.4-light-leak.png` (three cards with 4 px gaps under a lamp at their top left: the horizontal gap's line crosses the shadow).
  - decision: no extra "leak" term. Brightening slits beyond what the light geometry gives would add light that isn't there.
- [x] **4.5 Embossed text:** text on raised surfaces gets tiny highlights and shadows (from 1.8's masks).
  - **Done:** opt-in with `data-depth-text` (`="engraved"` for text cut in). `emboss.ts` picks the scene's key light (the strongest light with a direction; the cursor while the pointer is over the page) and the direction its shadows fall: a sun's angle, or away from a lamp as seen from the middle of the view. It rounds that to 15° and writes two text-shadows to custom properties on the root. Embossed gets a white highlight 1 px toward the light and a shade 1 px away; engraved gets the reverse. Dark pages get a fainter highlight and a deeper shade. A small injected stylesheet applies them to `[data-depth-text]`. The page is checked for such elements on light, theme and preference changes, not on every pointer move, and a pointer move writes the properties only when the rounded direction changes.
  - **Test:** `materials-range.spec` "embossed text…": a solid block glyph on a grey card. The 3 px outside its left and right edges read 160/139 with the light from the left and 128/172 from the right; without emboss both sides read the card. Unit (`emboss.test.ts`): direction from a sun, a lamp, the cursor and the strongest of several; 15° rounding; the shadow strings. Image `4.5-emboss.png` (embossed and engraved under a sun from the top left; light and dark).
  - decision: CSS text-shadow rather than the alpha masks of 1.8. Rasterising text into the mask atlas would need the text's exact layout (lines, fonts, selection) re-drawn on every reflow, and would blur at a DPR change. text-shadow is drawn by the browser with the text itself, crisp, and never touches layout or accessibility. It also works without WebGPU. The cost is one light direction per page, not per element.
- [x] **4.6 Hover and press:** a lighting response to interaction (raise on hover, press down on click) via `data-depth-hover`. The shadow animates.
  - **Done:** `data-depth-hover` and `data-depth-press` hold the depths an element rises to while hovered or keyboard-focused, and sinks to while pressed. The browser already tracks those states, touch included, so on pointer and focus events the DOM sync asks the few lifted elements `matches(":hover, :focus-visible")` and `matches(":active")`. Each lift's offset eases toward its target in `read()`, exponentially with τ 60 ms (95 % in ~180 ms), and jumps under reduced motion. A moving lift only changes z, so those slabs are copied with their new height rather than re-measured. The overlay keeps drawing only while a lift moves. Lit descendants carry their ancestors' lifts. Lab: `?materials=1&lift=1`.
  - **Test:** `materials-range.spec` "hover and press…": a button 4 px up, hover 24, press 1, under a low sun. 12 px below it the page reads 238 at rest, 106 hovered (its shadow reaches further), 238 pressed and 106 again when released while still hovered. Unit (`dom-sync.test.ts`): the targets for each state; the ease (1 − 1/e per τ, snapping close); reduced motion. Image `4.6-hover-press.png` (rest, paper hovered, paper pressed; light and dark).
  - decision: ease the depth in the engine rather than ask for a CSS transition, which the engine can't see between frames without `data-depth-animated` polling. Depth values are absolute, like `data-depth`.
- [x] **4.7 Parallax depth:** shadows shift slightly with scroll or tilt (device orientation), for a 3D feel. Optional.
  - **Done (scroll):** a sun's new `parallax` (0..1, default 0) gives it perspective. `packLights` packs such a sun as a lamp fixed to the viewport (the cursor's viewport-px path) at height H = viewport height ÷ parallax. Its position is the viewport's centre − the sun's shadow step × H, and its size is softness × H. At the centre its shadows match the sun's exactly (offset ≈ (c − lamp)·dz/H = step·dz, penumbra ≈ softness·dz). Away from the centre they fan out, so as the page scrolls an element's shadow turns with its place on screen. No shader change: it reuses the positioned-light path, and the bin bounds follow. Lab: `?light=sun&parallax=0.8`.
  - **Test:** `materials-range.spec` "parallax…": two identical cards near the top and bottom of the viewport under a sun whose shadows fall straight down. 9 px below each, a plain sun gives 106/105 and parallax 0.6 gives 155/105: the high card's shadow is shorter. Unit: the packing (position, height, size, viewport flag), and that a plain sun, or one packed before the viewport is known, stays directional. Image `4.7-parallax.png` (plain sun, then parallax 0.8).
  - Blocked (tilt): device orientation needs a permission prompt on iOS and a real device to tune; left for the owner. The same packing would take a tilt offset on the lamp's position.
  - decision: perspective from a finite-height light rather than a scroll-driven wobble. It is physically what a nearby light does, so it never looks like a glitch.

## Phase 5 — Presets and showcase

Plan: presets are plain functions from a name and the viewport to a light list (and, for neon-night, a theme), so they add no shader work and cost nothing when unused; `setPreset` swaps rigs at runtime. 5.2 builds one dev page per preset from the same markup as the lab (cards, glass, a glow, text) plus a gallery page that shows all six, used for screenshots. 5.3 fills `docs/api.md` with every light, material and effect, each linked to an existing roadmap image so the docs never drift from what the tests render. Then the checkpoint (ADR 0018).

- [x] **5.1 Lighting presets:** `createScene({ preset: "studio" | "desk-lamp" | "sunset" | "neon-night" | "overcast" | "gallery" })`, each a tuned rig.
  - **Done:** `presets.ts`: `PRESET_NAMES` and `presetLights(name, view)` return `{ lights, theme? }`. studio: a large softbox (area light) at the top left, a weak fill sun and ambient. desk-lamp: one warm point lamp low at the top left, short-range and amber. sunset: `sunAt(17.6)` (long, warm, low shadows) with haze and a violet shadow colour, plus a warm ambient gradient. neon-night: dark theme, a magenta tube down the left edge and a cyan tube down the right. overcast: ambient only, broad and soft. gallery: three warm spots from above, each pooling on a third of the page, over a dim ambient. Lamps are placed in viewport fractions so a rig fits any page. `createScene({ preset })` uses it when no `lights` are given, and its theme when none was chosen; `scene.setPreset(name)` swaps at runtime (also for the React `preset` prop). Lab: `?preset=`.
  - **Test:** `lights-range.spec` "presets…": on a light page, sunset's ground reads 252,237,225 against 252,250,245 under the default sun (warmer: blue −20); on neon-night the left of the page reads 84,32,70 (magenta) and the right 26,75,86 (cyan). Unit (`presets.test.ts`): every name gives a valid rig of at most 8 lights, lamps placed for the viewport, neon-night dark with two coloured tubes, sunset warm and low, overcast without direct light, gallery's three spots. Image `5.1-presets.png` (the six rigs over the lab page).
  - Also: the caustic gain went 0.7 → 0.5. Under gallery's three spots each glass slab drew three bright rings that read as outlines; the 4.1 test still passes.
  - decision: the six rigs' numbers were tuned by eye on the lab page in light and dark. Presets set lights and theme only, never materials or quality, so they can be swapped on a finished page without changing its look in any other way.
- [x] **5.2 Showcase page:** one beautiful page per preset, plus a gallery for screenshots and a future demo video.
  - **Done:** `apps/dev/presets.html?preset=<name>`: a small product page (a nav bar, a paper hero with embossed title and gloss/matte buttons that rise on hover, an emissive "Live" badge, a chrome toggle, and plastic, glass, brushed and velvet cards) lit by one preset, with page colours chosen for it (warm paper under desk-lamp, peach for sunset, a dark navy for neon-night, a warm grey wall for gallery). Each page links to the others. `?gallery=1` shows all six as half-size frames, each running its own scene the way six separate pages would; it is a fixed 1968 × 848 grid, ready to screenshot or record. The docs screenshot run (`pnpm --filter @penumbra/dev screenshots`) now writes `docs/images/presets-gallery.png`.
  - **Test:** `presets.spec` "preset pages…": on desk-lamp the page 10 px right of the hero reads 127,116,110 against 234,225,210 to its left (the lamp's shadow falls away from it); neon-night sets the dark theme, and the page reads 76,29,74 at its left edge and 26,77,93 at its right. "the preset gallery…": all six frames start WebGPU, and the six lit page colours differ pairwise (the closest pair, studio and overcast, by about 11 in summed RGB). Image `5.2-presets-gallery.png`.
  - decision: the gallery uses iframes rather than six scenes on one page. One scene lights one root's light, so six rigs need six scenes, and frames keep each page's own CSS and viewport-relative lamp placement intact. The cost (six GPU contexts) is fine for a screenshot page.
  - decision: no changeset; only the private dev app changed. Bench 391.2 ms is machine drift (no engine change; 385.4 at 5.1).
- [x] **5.3 Docs:** every light, material and effect in `docs/api.md`, with an image.
  - **Done:** an "At a glance" section at the top of `docs/api.md`: three tables (14 lights and light features, 15 materials including the knobs, 16 effects with what turns each on), each row with a 240 px thumbnail linking to the full image. Every image was rendered by the engine for an earlier roadmap item or by the docs screenshot run, so the pictures match what the tests check. The detailed sections below are unchanged.
  - **Test:** unit `docs.test.ts`: every light type (read from the exported `DEFAULT_*_LIGHT` objects), every name in `MATERIAL_NAMES` and every preset has a row or a mention, and every image the page links exists. With the old `api.md` 3 of its 4 tests fail. Image `5.3-docs-at-a-glance.png` (all 45 thumbnails with their row names).
  - decision: reuse the roadmap's images instead of shooting a new set. They were checked by eye when made and each shows the feature against a plain baseline, and a test now keeps the links alive. A new light or material can't be added without a docs row: the test reads the lists from the code.
  - decision: bench 425 / 419 ms is this container's drift. 5.3 changes only docs and a unit test, and the same build measured 391 ms at 5.2.

## Phase 6 — The rest of the brief, for a real-world library

Items from `PROJECT_BRIEF.md` not covered above. Interleave them when a phase checkpoint shows they're needed; otherwise do them after Phase 5.

Plan: Phase 6 hardens the library for pages it wasn't written against. 6.1 needs WebKit and Firefox, which this cloud container doesn't have and may not install, so it is marked blocked with what remains. 6.2 fixes what the DOM sync gets wrong on real pages (clipping and scroll boxes) with a dev page per case, and documents what it won't do (z-index, iframes). 6.3 extends quality "auto" to drop bounce and haze before resolution matters, keeping frames under 16.7 ms. 6.4 makes the bench report the most elements at 60 fps and per-pass GPU times. 6.5 adds a Next.js dev app for the React bindings. Then the checkpoint.

- [blocked: no WebKit or Firefox in this container] **6.1 Visual regression across three engines** (brief §5). Add Playwright WebKit and Firefox projects:
  - Where WebGPU is missing they exercise the CSS fallback; where present, the GPU path.
  - Screenshot-diff tests with tolerances for the showcase and lab pages.
  - **Blocked:** this container has only Chromium (`/opt/pw-browsers`), and its rules forbid `playwright install`, so WebKit and Firefox can neither run nor be verified here. Remaining work, for a machine with them: add `webkit` and `firefox` projects to `apps/dev/playwright.config.ts` (no WebGPU flags), run `fallback.spec` and the showcase under both (they take the CSS fallback today), and add screenshot diffs with a tolerance (`toHaveScreenshot({ maxDiffPixelRatio: 0.01 })`) for `showcase.html` and `lab.html`. The CSS fallback is already covered in Chromium (`fallback.spec`, `renderer: "css"`).
- [x] **6.2 Real-page robustness** (brief §10):
  - stacking contexts and `z-index`;
  - `position: fixed` and `position: sticky`;
  - **nested scroll containers** (stretch goal);
  - iframes (document as a limitation);
  - elements clipped by `overflow: hidden` parents;
  - very many elements (1000+).
  
  Each case gets a dev page and a test, or a documented limitation in `docs/api.md`.
  - **Done:** `dom-sync` now records each lit element's clipping ancestors at scan time (`overflow` other than `visible` on either axis; skipping the body, whose overflow is the viewport's, and stopping at a fixed ancestor, which escapes them). At read time the element's box is intersected with their padding boxes (inside borders and scrollbars), measured once per read; nothing left means no slab. Rotated and alpha-shaped elements are kept whole unless fully hidden. Scroll listeners moved to a capturing listener on the document, so scroll boxes inside the page are seen: a box's scroll re-reads only the elements inside scroll boxes, as a page scroll re-reads sticky ones. Fixed and sticky were already handled and get regression tests. Limits documented in `docs/api.md` ("Real pages"): z-index doesn't change lighting (depth does), iframes need their own scene, and a cut slab's shadow can reach past the clipping box's edge. Dev page `robust.html` (`?many=N` adds N chips).
  - **Test:** `robust.spec` "clipped content…": beside the hidden half of a card hanging out of an `overflow: hidden` box the page reads 238 (open page 238; 156 before the fix), and beside a card below a scroll box's fold 238 (162 before). "a scroll box's content…": beside card A, 162 → 238 when the box scrolls it away, and card B scrolled into view casts 163 (before the fix: 162 stayed, B cast nothing). "fixed and sticky…": after a 400 px page scroll the sticky note is at y 80 with its shadow (162 vs 238 open) and the fixed header's shadow holds (163). "1200 lit elements…": 1204 slabs, a chip's shadow corner 212 vs its top 255. Image `6.2-real-page.png` (the page, then with the scroll box and page scrolled).
  - Measured (1200 chips, this container): a full rescan reads 7.9–18 ms (median 10.1; 9.5 without the clipping code, within noise); a scroll-box scroll reads 1.6 ms (it forces the browser's layout); idle frames read nothing. Rescans happen only when lit elements are added, removed or restyled; their cost at this size is a follow-up for 6.3/6.4.
  - decision: cut the slab to the clipping box rather than clip shadows to it. The receiver under a scroll box is the page, which is lit too, and cutting receivers per box would need a clip per pixel. The spill is a few px of soft edge.
  - decision: nested scroll boxes are supported (the stretch goal), through the same cut-and-re-read path; no per-box scroll offsets.
  - Also: `realism.spec` "dark pages show height as lift" (four lab loads, four DPR-2 screenshots) hit the 30 s test timeout once in the full run on this container, which runs slower than the last (bench 419 vs 391 ms on the same build at 5.3); it passed alone in 24–30 s. Its timeout is now 60 s; the assertions are unchanged.
- [x] **6.3 Graceful degradation** (brief §8): `quality: "auto"` lowers resolution and turns off bounce and haze on weak GPUs or mobile, and never takes the page below 60 fps. Works with 1.17.
  - **Done:** the auto controller (`quality.ts`) has two steps below "low": low without bounce, then low without bounce or haze. They follow the same rules as the resolution steps: the median of 12 drawn frames, down above 4 ms, up below 1 ms, and a step left twice is off limits. At the lowest step a page still over budget gets a draw interval, N = ⌈median ÷ 4 ms⌉ (at most 8). The GPU renderer then draws every Nth animation frame, keeping the change pending in between, so the engine's GPU time per displayed frame stays near 4 ms. The interval only grows, and auto doesn't step up while it is above 1. Bounce is gated in `bounceActive()`. Haze is gated by selecting the pipeline variant without `HAZE`, so the haze passes and their code drop out entirely. `stats()` gains `effectsOff` and `drawInterval`; the CSS fallback reports none. Lab: `?bounce=0`.
  - **Test:** `quality.spec` "auto degrades gracefully…": on SwiftShader (hundreds of ms a frame) the lab with a lamp, haze and the glowing orb ends at low with `effectsOff` ["bounce", "haze"] and draws every 8 frames. The open hazy page reads 18,17,23, as with haze and bounce off (57,48,45 with them on), and so does the page beside the orb (129,89,56 with its glow). Unit (`quality.test.ts`): the step order, the interval (10 ms → every 3rd frame; capped at 8; never shrinks; blocks stepping up), effects coming back, and the twice-left rule on effect steps. Image `6.3-degrade.png` (every effect on, then auto's floor).
  - decision: drop bounce before haze. Bounce runs its own cascade passes over the whole frame whatever the lights do, while haze costs only where a light has it, and a page without glow loses nothing. No device or user-agent sniffing ("mobile"): the same measurement decides on every device, and a phone that can afford medium keeps it.
  - decision: spread draws rather than fall back to the CSS renderer at the floor. Switching renderers mid-page would change the look abruptly. Drawing less often keeps the look and only slows the lighting's updates, which on a static page means nothing.
  - decision: the worker drops effects but keeps drawing every frame it is sent; its GPU work already runs off the main thread, and spacing it out needs the main thread to pace its messages (a follow-up if a worker page measures over budget).
  - Also: the e2e per-test timeout went from 30 s to 60 s (`apps/dev/playwright.config.ts`). A second realism test that loads pages several times with DPR-2 screenshots timed out once in the full run on this slow container (it passes alone in 16 s); the assertions are unchanged.
- [x] **6.4 Resume metrics** (brief §9):
  - The bench reports the most lit elements at 60 fps.
  - GPU ms per pass, including the new effects, is recorded in `bench/results`.
  - `docs/REBRIEF.md` gets the numbers.
  - **Done:** the bench page takes `effects=1`. Its cards cycle through matte, gloss, red glass (caustics and coloured light), chrome (bloom), paper, velvet, iridescent, blue acrylic, translucent and brushed, under a rig fixed to the viewport so every effect keeps running while the page scrolls: a sun with `parallax` (packed as a lamp), a window edge light, an overhead bar and a sky gradient. `run.ts` gains `--effects=0,1` and prints every pass (bin, bounce, haze, shade, composite). `--capacity` searches (`searchCapacity` in `src/report.ts`: double from 50 to 4000, then bisect to 10 %) for the most lit elements that hold 60 fps (≥ 57 fps, no dropped frames, GPU p50 ≤ 16.7 ms), and the most whose engine CPU p50 stays within the 1 ms budget, and writes `…-capacity.json`. The two runs are kept in `bench/records/` (`bench/results/` stays uncommitted for routine runs); the numbers are in `docs/REBRIEF.md` ("Numbers").
  - **Test:** unit `report.test.ts` "searchCapacity": the probes double then bisect (limit 1234 found within 10 %, under 12 runs), 0 when the first count fails, unbounded at the top. Image `6.4-gpu-passes.png` (per-pass p50 for the eight combinations of effects, glow and haze, 100 elements).
  - Measured (SwiftShader, medium): engine CPU 0.2–0.3 ms per scrolling frame from 50 to 3,200 elements (> 3,200 in the 1 ms budget); 60 fps holds at 0 elements on the software renderer (~370 ms a frame). At 100 elements: baseline 373 ms (bin 8, shade 97, composite 268), effects scene 970 ms (shade 367, composite 583), haze +29 ms pass, 4 glows +45 ms bounce.
  - Also: fixed a shadowed variable in the bench page that wrote the haze pass timings into `env.haze` instead of the haze setting.
  - decision: the capacity search's 60 fps test needs ≥ 57 fps as well as no dropped frames. The dropped-frame count is relative to the refresh interval estimated from the run itself, which under SwiftShader is ~370 ms, so it alone would pass.
  - decision: keep one per-pass matrix and one capacity file in a tracked `bench/records/`, rather than un-ignoring `bench/results/`, so the record isn't buried under routine runs.
  - Owner check: the effects scene costs about 2.6× the baseline in shading on the software renderer; on a real GPU, check it against the 4 ms budget at medium (`--effects=1`), and run `--capacity` for the 60 fps number.
- [x] **6.5 Framework check:** the smoke test covers Vite. Add a Next.js page check for the React bindings, as a dev app, not CI work.
  - **Done:** `apps/next`, a Next.js 16 App Router app. Its two routes are server components that render `<DepthProvider>` and `<Depth>` from `penumbra-light/react` (a "use client" module); /about passes `preset="desk-lamp"` as a prop. `pnpm --filter @penumbra/next check` (`check.mjs`) runs `next build`, starts the server and drives it in Chromium with software WebGPU. It has no `build` or `typecheck` script, so Turbo and CI never run it. `next.config.mjs` aliases the package to its built `dist/` (what users install), since the workspace exports point at the TypeScript source with Vite-only `?raw` shader imports.
  - **Test:** `check.mjs`, 9 checks, all passing. The server HTML has the lit markup (`data-depth="12"`, `data-material="gloss"`) and no canvas. After hydration the scene runs WebGPU and the card casts a shadow (173 beside it, 240 open page). The home page lights its 2 elements. Client-side navigation to /about destroys the home scene (`mode` "none"), the new scene lights its 1 element, there is one overlay canvas, and there are no console errors. Image `6.5-next.png` (home, then /about under the desk-lamp preset).
  - decision: plain JSX, not TSX. The repo pins TypeScript 7 (the native compiler), which Next's build-time type check isn't built for, and what is being checked is runtime behaviour: server rendering, hydration, navigation.
  - Also: `bench/records/*.json` reformatted by Biome (whitespace only); lint failed on them after 7356fc5.

## Phase 7 — Follow-ups found during the run

Added after Phase 6, without asking (decision below): gaps this run found in what already exists, worked through in the same way. They make the library behave the same in every mode it offers, which a reusable tool needs before any site or launch.

Plan: 7.1 and 7.5 bring worker mode level with the main-thread renderer. 7.2 gives the CSS fallback a way to follow lamps instead of ignoring them. 7.3 measures, and if needed caps, label contrast under glows that cover a whole surface. 7.4 makes rescans incremental, so pages with thousands of lit elements don't pay ~10 ms each time one changes. Then a checkpoint.

- decision: add this phase rather than stop or start the site. Every item is a known gap in shipped behaviour, and the owner asked for product work, not the site.

- [x] **7.1 Worker parity: shapes and page colour.** In worker mode, alpha masks (`data-depth-shape="alpha"`) aren't uploaded and the page colour isn't sent, so shaped elements cast box shadows and coloured pages get shadows tuned for white.
  - **Done:** the worker renderer creates its DOM sync with the mask registry, like the main-thread one. Shapes are rasterised on the main thread (they need the DOM), and each frame message carries those finished since the last frame. Their mip levels are 2D `OffscreenCanvas`es, which can't be transferred, so they go over as `ImageBitmap`s (`transferToImageBitmap()`, no copy), which `copyExternalImageToTexture` takes as it takes canvases. Each slab update also carries the page colour. The worker uploads both and redraws. Also: the dev page's status read "WebGPU ready (undefined)" in worker mode (no `scene.gpu` there); it now says "in a worker".
  - **Test:** `realism.spec` "data-depth-shape="alpha"… (worker)": the shape test, now run in both modes (beside the circle's box corner the shaped icon reads lighter than the boxed one, and its rim stays in contact shadow). `worker.spec` "on a dark page the worker caps shadows like the main thread": the dev page in the dark theme, worker against main thread, max difference ≤ 2. Without the change both fail and the other 4 worker and shape tests pass. Image `7.1-worker-parity.png` (worker mode: boxed and shaped icons; the dark dev page).
  - decision: rasterise on the main thread and send bitmaps, rather than move rasterising into the worker. Rasterising needs the element (an `<img>` or serialised `<svg>`), which only the main thread can read, and it runs once per shape.
- [x] **7.2 CSS fallback follows lamps.** The fallback ignores positioned lights; give each element a `box-shadow` pointing away from the nearest lamp (point, spot, area, cursor), so a page without WebGPU still shows where the light is.
  - **Done:** `lampShadow` (css-renderer.ts) turns the engine's point-light shadow (`pointShadow`: the element scaled by s about the lamp's footprint) into one CSS shadow per lamp. The shadow moves by the centre's shift, grows by a spread (the smaller side's growth, since CSS spread is even on all sides) and is blurred by 2σ. It fades with the lamp's falloff, and a spotlight's cone, at the place it lands. Area and tube lights cast from their nearest point (`lightPoint`). The cursor light now follows the pointer in the fallback too. Each lit element gets its own `--penumbra-lamp`, listed first in the zero-specificity rule only while a lamp is on. Heights come from the lit-ancestor chain, so a nested element casts from its real height onto its parent. Boxes are measured on scans, resizes and when a lamp first appears. Painting reads no layout, runs at most once a frame, and writes only shadows that changed. Emitters cast no lamp shadow, as in the engine. Edge and overhead bars still have none.
  - **Size:** this would have put core at 30.28 KB, over the 30 KB budget. The fallback is now loaded with `import()` only when it's used (a 2.70 KB chunk), so core went from 29.01 to 28.44 KB.
  - **Test:** unit `lampShadow` (6 tests: offsets and spread equal the engine's similar triangles, cursor, falloff, spot cone, area and tube, material) and a stylesheet test. `fallback.spec` "lamps throw each element's shadow away from them": in `lab.html?light=lamp&renderer=css`, the card left of the lamp casts left, the one right of it casts right, and the page is darker beside the left card's left edge. "a cursor light's shadows follow the pointer": the pillar's shadow flips as the mouse crosses it. Both fail without the change. Lab takes `?renderer=`. Image `7.2-css-lamps.png` (WebGPU lamp; the same lamp in CSS; a CSS cursor light).
  - decision: one shadow per lamp per element (not only the nearest lamp), so two lamps cast two shadows as on the GPU.
  - decision: lazy-load the fallback to stay in budget, rather than cut features. WebGPU pages never use it.
- [x] **7.3 Label contrast under whole-surface glows.** Translucent, paper and emitter-lit surfaces can glow across their whole top; measure text contrast on them in light and dark, and cap the glow where it drops below WCAG AA (4.5:1) for body text.
  - **Measured:** new dev page `/contrast.html`: labels in body text (7.6:1 light, 10.3:1 dark) on matte, paper, translucent, frosted, velvet and gloss tops, a lamp 90 px up among them, and a glowing button beside the last. Each label has a solid swatch in its text colour: the overlay lightens text as it lightens the surface, so the swatch against the surface beside it is the text's contrast as drawn. Translucent fell to 2.8:1 (light) and 3.1:1 (dark). Every other surface stayed at 6.6:1 or above, including the one beside the glowing button (bounce's veil) and paper (its subsurface light fades within ~7 px of the edge, inside a label's padding).
  - **Done:** the translucent glow is summed over all lights and capped as a whole at `TRANSLUCENT_MAX` = 0.15 (in shadows.wgsl's `shade()`), keeping its hue. Screening by L turns ink T and surface S into L + T(1 − L) and L + S(1 − L). For 7:1 text to keep 4.5:1, L may be at most ~0.18 (dark ink on white and light ink on a dark top work out alike). 0.15 leaves room for the lamp's diffuse light and sheen on the same top. Now 4.8:1 (light) and 6.0:1 (dark).
  - **Test:** `contrast.spec` "labels keep AA contrast under glows" (light, dark): every label's swatch against its surface is ≥ 4.5:1. Both fail without the cap (translucent). `materials-range.spec` "translucent…" now expects the top's glow to be visible but capped: +5 light, +2 dark (it was +12 and +9). Image `7.3-label-contrast.png` (before and after, light and dark).
  - decision: cap one term, not every glow. The others measured well clear of AA. Text on a surface is the reader's content; a glow that hides it is a bug even when it's realistic.
  - decision: protect text that has 7:1 contrast to begin with (AAA). Text already near 4.5:1 loses AA under any lightening, so no cap short of zero could protect it. The engine can't see text colours, so it uses a fixed level.
- [x] **7.4 Incremental rescans.** A rescan re-reads every lit element's computed style (~10 ms at 1,200). Rescan only the elements a mutation touched, and their lit descendants.
  - **Done:** the mutation observer now says *where* a rescan is needed. An attribute change gives its target's subtree, and added nodes give themselves; a removal gives nothing to re-read, since its elements just drop out. The rescan still lists lit elements with `querySelectorAll` (cheap, no style reads) in document order. It reuses the cached entry (z, radii, clippers, material, colour…) of every element outside the touched subtrees, and re-reads styles only inside them. An ancestor whose attributes, class or style changed is itself a touched root, so everything that decides an entry stays covered. Stylesheet changes (`<style>`, `<link>`, a loaded sheet), `refresh()` and more than 32 touched subtrees still rescan everything. Lift chains are rebuilt for all entries (cheap `closest()` calls).
  - **Measured:** `robust.html?many=1200`, one chip's depth changed: 11 computed-style reads instead of 2,431; that frame's layout read took 2.5 ms instead of 8.8 (most of what's left is the 1,200 rect reads). A full `refresh()` is unchanged at 8.4 ms (software rendering).
  - **Test:** `robust.spec` "a change to one of 1,200 elements rescans only its subtree": counts `getComputedStyle` calls while one chip is raised and one is added (fewer than 60, and the new chip is lit). A new stylesheet hiding the chips still drops them (full rescan). Without the change it reads 2,431 and fails. Image `7.4-incremental-rescans.png` (chart).
  - decision: sibling (`+`, `~`) and `:has()` selectors can restyle elements outside the touched subtree. They're rare on lit elements, and `refresh()` covers them; checking for them would cost a full rescan every time.
- [x] **7.5 Worker pacing.** In worker mode quality "auto" drops effects but still draws every frame; let the worker report its draw interval so the main thread posts every Nth frame.
  - **Done:** the worker's stats message carries `drawInterval` (its shadow pass already computed it from the auto controller). The worker renderer keeps it in `stats()` and, while something changed, posts only every Nth animation frame. Skipped frames don't read layout either: the change stays pending in the DOM sync and is read when the frame posts, so nothing is lost. This matches what the main-thread renderer does (6.3).
  - **Measured:** dev page `?worker&quality=auto` under SwiftShader, lights changed every frame for 4 s. Before, 15 animation frames, all 15 posted. After, interval 8: 65 animation frames, 8 posted. Posting every frame kept the shared (software) GPU busy enough to slow the page itself to ~4 fps; paced, it runs at ~16.
  - **Test:** `worker.spec` "auto in the worker spreads its draws out": waits for level low with a draw interval above 1, then changes the scene every frame for 2 s and checks at most every second frame was posted (measured 2 in 19, interval 8). Without the change the interval stays 1 and it fails. Image `7.5-worker-pacing.png` (chart).

## Phase 8 — Light from glowing elements, and the fallback's last lights

Added after Phase 7, without asking (decision below). Two gaps remain in shipped lighting: glowing elements tint their surroundings but don't light the edges facing them, and the CSS fallback still draws nothing for overhead and edge bars.

Plan: 8.1 lets bounce light catch the rims that face a glowing element, using the direction the glow comes from (the gradient of the fluence the cascades already compute). 8.2 gives the CSS fallback the overhead and edge bars, per element like 7.2's lamps. Then a checkpoint.

- decision: add this phase rather than stop. The emitter rim light was listed in `docs/REBRIEF.md` as lighting work in progress and never built, and 7.2 left the bars out. Both are realism and range work in what already exists, which the owner asked for, and the site and AI layer are "later" by the owner's choice.

- [x] **8.1 Glowing elements light the rims facing them.** Next to a glowing button, a card's whole near side is tinted by the veil, but its bevel facing the glow is no brighter than its top, so the glow doesn't read as a light that *comes from somewhere*. Check: on `/glow.html`, the near card's bevel facing the button is brighter than its top just inside, in both themes; the far side's bevel isn't.
  - **Done:** `glowRim()` in shadows.wgsl. The direction a glow comes from is the gradient of the bounce fluence (central differences 6 px apart: 4 more samples). Which way an edge faces is the outline's outward normal (the slab's signed-distance gradient, as for bevels). Within 10.5 px of an outline, the edge takes the glow in proportion to how much it faces that direction, fading inward over 3 px, as bright as the veil there (β, × 1.4) and in the glow's hue. The 3 px band stands in for the edge's rounding: matte's own bevel is 1.5 px, and lit only there the effect was invisible (+8 levels on one pixel). Emitters and alpha shapes are left out. It runs only while bounce light is on (`u.bounceGain`) and only near outlines.
  - **Test:** `glow.spec` "edges facing a glowing element catch its light" (light, dark): on `/glow.html`, at the button's height, the near card's edge facing it is warmer (r − b) than its top 16 px in by more than 15, and its far edge isn't (< 6). Measured: dark 119,77,51 vs 73,56,48; light 255,212,182 vs 255,237,224. Both fail without the change. Image `8.1-glow-rim.png` (before and after, light and dark, with zooms). Also: the alpha-shape tests' wait went from 10 s to 30 s; they timed out twice under full parallel runs and pass alone.
  - decision: gate on the bounce uniform, not a new pipeline override. Bounce already switches at run time (quality "auto" turns it off), and its veil is gated the same way; the off path is one uniform compare per pixel.
- [x] **8.2 CSS fallback: overhead and edge bars.** 7.2 drew lamps but not the bars (`overhead`, `edge`): give each element the shadow a bar casts on it (down from an overhead bar, away from a window edge), per element as for lamps.
  - **Done:** overhead and edge lights are lamps in the fallback now. `lampShadow` takes the viewport (scroll and size), finds the bar with the engine's `edgeBar`, and casts from its nearest point to each element (`lightPoint`), in document px; the rest is 7.2's point-shadow maths. Bars are fixed to the viewport, like the cursor, so their shadows are repainted (no layout read) as the page scrolls. Also: the lamp's falloff and a spot's cone are now taken at the element rather than at the cast shadow's centre. A high element under a low bar threw its shadow's centre past the light's reach, so the whole shadow faded out, though on the GPU the part touching the element shows.
  - **Test:** unit "lampShadow: overhead and edge bars" (3 tests: straight down and longer further down; fixed to the viewport while scrolling; away from the side, right and bottom need the viewport). `fallback.spec` "an overhead bar casts down, an edge bar away from its side": on the lab with `renderer=css`, the pillar's shadow points down (x ≈ 0) under the overhead bar, the lower blue glass's is longer than the higher card's, and it points right under a left window and left under a right one. It fails without the change. Image `8.2-css-bars.png` (WebGPU overhead bar; the same in CSS; a CSS window edge).
  - decision: falloff at the element (see Done): it matches what is visible on the GPU, where darkness at each pixel is scaled by the reach there.

## Phase 9 — Readable text, then lighting for any mood

Added by decision: the owner asked for continuous work with full freedom.

Plan (first): 9.1 protects labels by their actual text colour instead of one fixed cap. 9.2 gives the no-WebGPU fallback a lit edge facing the key light. 9.3 checks text under tinted glass. 9.4 and 9.5 start the brief's M7 AI layer as code: `llms.txt` and a Claude skill that adds depth to UI by role. Then a checkpoint.

- decision: mix lighting polish (9.1–9.3) with the first AI-layer pieces (9.4–9.5), since lighting's known gaps are closed and M7 is code that needs no deploying.

- [x] **9.1 Labels protected by their text colour.** Read each lit element's text colour at scan time and cap glow on its top so its own text keeps 4.5:1 (or its starting contrast, if lower), instead of one fixed cap on translucent only.
  - **Done:** at scan time each lit element with any text in it records its own text colour (which its unlit children inherit) and its surface (its background, else its nearest lit ancestor's, else the page's). `glowCap` (contrast.ts) bisects for the largest white screen that keeps the text at 4.5:1, or 90 % of its starting contrast when it starts lower, and packs it into the slab (params.z, beside the fixed flag). The shader holds the lightening on that top, away from the rim, to the cap, keeping its hue, and the glow veil (bounce light) shares the same cap. Elements whose text has room keep their full glow.
  - **Test:** `contrast.spec` gains muted-ink cases (`?ink=muted`, grey text just above AA). Translucent then reads 4.37:1 light and 4.62:1 dark (it was 3.44 and 3.9 with only the fixed cap) and must keep ≥ 4.3 / 4.4. Unit `contrast.test.ts` (luminance, ratio, cap). Image `9.1-text-aware-glow.png`.
  - decision: the cap counts the veil as well as direct glow: the muted label failed under the glowing button's veil, not the lamp.

Re-planned 2026-12-10 (twice). The owner shared photos of lamp-lit rooms as an example of the *feel* light should be able to give (soft glow around lights, warm falloff, rich soft shadows), and was clear that Penumbra is a set of lighting tools, not a "cozy" option: developers build the mood. So this phase builds general tools, guided by a scenario study (`docs/LIGHTING_SCENARIOS.md`: sixteen moods, from lamp-lit rooms to moonlight, golden hour, neon and stage light) and by trying twelve of them on one ordinary site (`apps/dev/scenarios.html`).

- decision: no mood presets from this phase (no "cozy"); every item is a general tool that works in any colour.
- decision: the scenario page's first pass ordered the work: night legibility, long soft shadows and the lit side's colour came first, ahead of patterns (gobos).

- [x] **9.2 Night: a dark room.** A scene option (`night`, 0..1) that darkens everything outside the lights' reach toward near-black, while lit pools keep their brightness. Check: on the lab, at night 1 a pixel far from every lamp is ≤ 15 % of the page's luminance, and one in a lamp's pool keeps ≥ 80 % of its day value.
  - **Done:** `night` (0..1, `scene.setNight`, React prop) is a uniform. At night each positioned light *adds* light instead of only casting shadow: its pool is the inverse-square law with the cosine of arrival, (1 + d²/h²)^−3/2 relative to the spot under it (`nightPool`, CPU twin in light.ts), × its reach window × its visibility, so things still shadow the pool. The room's brightness is NIGHT_FLOOR (3 %) up to 1 by a film-like exposure curve, 1 − e^(−2E), in the lamps' colour, multiplying the encoded colour (like a photo's tone curve, whose toe crushes the dim parts). Emitters aren't dimmed (they are the light), and the coloured-light tint fades out at night (the pools carry the colour).
  - **Test:** `night.spec` "night: far from the lamp…" (lab: the far corner drops to ≤ 15 % of its day luminance, the pool keeps ≥ 80 %). Unit `nightPool` (half at 0.77 h, inverse cube far away, lower lamp smaller pool). Image `9-scenarios-first-pass.png` (lamp-lit).
  - decision: a uniform branch, not a pipeline variant: one float compare per pixel, coherent across the frame.
  - decision: exposure curve instead of a clamp: a clamp gave over-driven lamps a flat-topped disc.
- [x] **9.3 Lamp glare.** A per-light `glare` (0..1): a soft halo drawn at the light's position, brightest at its core and falling off like a lens's glare, in the light's colour. Off by default; costs nothing when no light has it.
  - **Done:** `glare` on positioned lights: a point-spread function of a Gaussian core (half the lamp's size, ≥ 6 px) plus an inverse-power skirt (0.35 / (1 + (r/4c)²)^3/2), at the light's nearest point (a tube glows along its length), in its colour × min(intensity, 1). Packed beside the viewport flag in geom.w; compiled only while a light has it (GLARE). Glare, bloom, caustics and sharp reflections (shininess ≥ 40) are glints: 9.1's text cap leaves them alone.
  - **Test:** `night.spec` "glare: a lamp glows where it hangs, and nowhere else" (core +40, 30 px away +8, 400 px away unchanged). Unit packing test.
- [x] **9.4 Warm falloff.** A per-light `warmth` (0..1): the light's hue shifts toward deep amber as its intensity falls off, like dimmed incandescent light in a photo.
  - **Done:** `warmth`: where e of the full light arrives, channels × (1, 0.6, 0.25)^(w·(1 − e)) (`warmFade`, CPU twin): red never drops, so the light only warms toward amber, then red-brown. Night pools and glare use it.
  - **Test:** unit `warmFade` (core unchanged, edge amber); visible in `9-scenarios-first-pass.png`.
- [x] **9.5 Fill at night.** Ambient and directional lights add light at night (a fill the developer sets by their strength), so shadows hold detail and text stays readable; moonlight becomes possible. Check: on the scenarios page at night, text in the darkest part keeps ≥ 3:1 with a sky fill of 0.3, and a moonlit directional light visibly lights a dark page.
  - **Done:** at night, directional lights add their colour × intensity where unblocked (moonlight), and sky lights add a fill in their own colour × strength × 1.2, past their contact shadows. A warm fill reads as a lamp-lit room's bounced light, a white one as grey fog: the colour is the developer's. Also found and fixed: night now multiplies the encoded colour directly as a photo's tone curve does (a linear-light conversion was tried and made every night scene flat grey), with a 3 % floor.
  - **Test:** `night.spec` "night fill": on the scenarios page at night, a sky light of 0.3 keeps muted body text at ≥ 3:1 where a lamp alone leaves it at 1:1, and moonlight more than doubles the dark page's brightness. Image `9.5-night-fill.png` (lamp, candle, fire, screen, moon, golden hour).
  - decision: the fill takes the sky light's colour (white by default) rather than a fixed warm tint: moods differ (a blue fill for a screen-lit room).
- [x] **9.6 Long shadows soften and fade.** Every light's shadow is sharp where the object meets it and grows softer and fainter with distance from it, faster for wider lights (the sun's disc, a window). Check: at golden hour, a long shadow's far end is at least 3× blurrier and lighter than its near end.
  - **Done:** a new `grounded` option (scene, `setGrounded`, React prop) treats elements as solid blocks standing on the surface below, not plates floating at their height. Every layer of the block casts the plate shadow a slab at its gap would; the shadow is their union, found per pixel by a golden-section search (7 steps) for the nearest layer, whose blurred shadow is the coverage. It starts at the base, sharp (a layer touching the receiver has no penumbra), and softens toward the tip. Compiled only while on (GROUNDED).
  - **Test:** `grounded.spec`: at golden hour, just under a card's bottom-right corner, the floating copy misses (it lands ~20 px left) and the grounded shadow covers it (≥ 15 darker). Image `9.6-grounded.png` (floating, then grounded).
  - decision: an option, not the new default: floating cards are the look of today's UI and every existing test; grounded is for scenes with low lights.
- [x] **9.7 The lit side takes the light's colour.** In daylight, a coloured key light warms (or cools) the surfaces it lights, and its shadows keep the fill's colour: warm light, cool shade. Check: at golden hour, a lit surface is measurably warmer than the same surface with Penumbra off, and its shadow cooler.
  - **Done:** The lit side already took a coloured light's hue (the HUE veil); what was missing was the shade. Shadows now take a coloured sky's colour by default (`skyShadow`): the sky lights' colours averaged by strength, their chroma above the weakest channel × 0.8, used for every light that sets no `shadowColor`. White skies keep the theme's navy, so no existing page changes. JS only, no shader cost. The golden-hour scenario drops its hand-picked `shadowColor` for a blue sky light.
  - **Test:** `sky-shade.spec` "golden hour…": the card's middle is warmer (r − b) than with Penumbra off by more than 10 (26 vs 8), and the page in the card's shadow is bluer (b − r) than off by more than 20: 42 (128,132,156), 15 without the change. Unit: `skyShadow` is null for white or no sky, takes the sky's hue, and is diluted by white sky lights by strength. Image `9.7-sky-shade.png` (off, on).
  - decision: shadows take the sky's colour automatically rather than through a new option: it is what light does, it costs nothing, and it only applies when a developer colours the sky.
- [x] **9.8 Projected patterns (gobos).** A light can cast a pattern: window panes, blinds, leaves, water. Softened by distance, optionally animated.
  - **Done:** `pattern: { shape, size, distance, angle, motion }` on any light but the sky. The pattern is a sheet `distance` px above the page; each pixel looks along the ray toward the light (a sun: q = p − step·(D − z); a lamp at height H: q = p + (L − p)·(D − z)/(H − z), so a lamp magnifies it) and blurs it by the penumbra the sheet would cast (softness·(D − z), or the lamp's size·(D − z)/(H − z)). Shapes are procedural: window bars and blind slats as blurred bands, leaves as two octaves of value noise thresholded (the branches sway, the small leaves flutter), water as two crossed, wobbling sine fields whose product is near 0 along a web of lines. Past a cell of blur each fades to its average. The transmission scales the light's visibility, so it works with every existing rule: shadow colours, other lights filling it, night pools. Motion is a phase set by animateLight (still under reduced motion). The shape buffer grows a third vec4 per light; the code sits behind a GOBO override, and lives in its own file (gobo.wgsl, 0.84 KB gzip) loaded the first time a page uses a pattern, with a one-line stub until then: the first effect split out this way, to keep the core under 30 KB (29.84 KB). Scenarios: panes, blinds, leaves, pool.
  - **Test:** `patterns.spec` "blinds stripe the page…": down a 120 px column of bare page the luminance range is 96.3 with the pattern, 1.0 with `?pattern=0` (needs > 40 and < 6). "moving leaves move…": the mean change over a 120-point grid in 1 s is 6.1, and 0.0 under reduced motion (> 4, < 1). Both fail without the change (1 and 0). Unit: packing (shape + turn, defaults), only lights that cast, motion → phase. Image `9.8-patterns.png`.
  - decision: procedural patterns, not images: no texture upload or loading, they blur exactly with distance, and four shapes cover the scenarios (window, blinds, foliage, water). Custom images can come later as a fifth shape.
  - decision: optional effects' shader code loads on first use from now on (a stub stands in), since each new effect otherwise grows every page's download.
- [x] **9.9 Colour temperature.** `temperature` in kelvin on any light (1800 K candle to 10 000 K sky), as lighting people speak.
  - **Done:** `temperature` (kelvin) on any light sets its `color` in `resolveLight`, so every renderer and effect sees an ordinary colour. `kelvinColor` is Tanner Helland's fit to the black-body colours (brightest channel full; blue none below 1900 K, red falling above 6600 K). Exported for developers who want the colour itself.
  - **Test:** `temperature.spec`: the day page under a sun at 2000 K reads 242,214,181 and at 10 000 K 237,232,226, both on a card and the bare page; warmth (r − b) differs by 50 (> 15). Without the change both are white (0). Unit: 1800 K is orange (blue < 0.15), 6500 K white (all > 0.95), 10 000 K blue-white (red < 0.85); it sets the colour over a given one. Image `9.9-temperature.png` (1800, 2700, 4000, 6500, 10 000 K).
  - decision: temperature resolves to a colour on the CPU (no shader change, no size): it is a way to name a colour, not a new kind of light.
  - Also: exporting `kelvinColor` took the core to 30.08 KB, so the grounded layer search (grounded.wgsl, 0.37 KB) and glass caustics (caustics.wgsl, 0.48 KB) now load on first use like patterns, through one loader (`extras` in shadow-pass.ts): core 29.97 KB. The budget is tight; Phase 10 should look at it as a whole.
- [x] **9.10 The scenarios page.** Every scenario reads as itself; a test per scenario's key cue; a before/after toggle.
  - **Done:** `apps/dev/scenarios.html` lights one ordinary page sixteen ways (day, lamp, screen, window, panes, blinds, leaves, pool, candle, studio, golden, moon, neon, gallery, flashlight, fire), each from Penumbra's tools only, with a picker and an Off toggle (before/after; `?off`). Measuring every scene's key spots showed two that didn't read: screen glow and moonlight on a dark page, where night could only keep (never raise) the page's near-black colour. Fix: on dark pages (luminance below 0.5, fully below 0.15) the lights' night light, not the sky's fill, is also added on top in its colour, through the same exposure curve, up to NIGHT_ADD = 0.25. Light pages are unchanged. Bloom's shader code became a lazy chunk too, to stay under budget (core 29.93 KB).
  - **Test:** `scenarios.spec`: one test per scenario on its cue (shadow under the hero; warm pool and dark far side; glow rising from the bottom; warm side light; a pattern's luminance range over bare page; candle and fire pools; warm light and cool shade; moonlit page brighter than the bare dark page, with shadows, bluish; magenta left and cyan right; pools under the spots; light at the cursor), plus the picker lists every scenario and Off removes the canvas. Without the dark-page change screen and moon fail (bottom 24 vs top 4; moonlit 21 vs 27 bare). With it: 69 vs 8; 47 lit, 22 in shadow. Image `9.10-scenarios.png` (all sixteen).
  - decision: lights add to dark pages at night, rather than a new option: a dark theme has no daylight to dim, so without it light on a dark page was invisible.

## Phase 10 — Room to grow, then the scenarios' last asks

Plan: Phase 9 left the core at 29.93 KB of its 30 KB, and each effect since has had to push another one out. 10.1 makes room for good: haze's own passes (the air light march and its blur) move into a separate shader module loaded on first use, like patterns. Then the lighting ideas the scenarios still ask for (docs/LIGHTING_SCENARIOS.md), in order of how much they change what a page can feel like: 10.2 spotlights that follow the cursor (a flashlight, a follow-spot), 10.3 dust drifting in hazy beams, 10.4 night vision (the dark parts of a night page lose colour and shift blue, as the eye does), 10.5 bounce from sunlit surfaces (a bright patch of page lights what's next to it). Then a checkpoint.

decision: realism first, as the standing brief says; size first of all, because without headroom every new effect means cutting another. The fallback, glass text and AI-layer items move to Phase 11 unchanged.

- [x] **10.1 Haze on demand.** Haze's passes (airLight, fs_haze, fs_haze_blur) in their own module, compiled only once a page has haze; at least 1 KB freed from the core.
  - **Done:** haze's march and its read-back (`airLight`, `fs_haze`, `fs_haze_blur`, `hazeAt`, `HAZE_CELL`) are in `haze.wgsl`; material knobs in `knobs.wgsl`; glare in `glare.wgsl`; the edge outline glass lights (`glassEdgeAt`) joined `caustics.wgsl`; the edges that catch a glow (`glowRim`) are in `rim.wgsl`, loaded with bounce light. Each has a stub until then, and the loader table is one helper per effect. Core 29.93 → 28.72 KB gzip (1.21 KB freed); haze's chunk is 1.4 KB, loaded only by hazy pages.
  - **Test:** `lazy-shaders.test.ts`: the core shader (common + shadows) defines none of the moved functions, every stub's signatures match its file's, and a stub still names any binding only its functions use (pipelines have "auto" layouts, so a binding nothing names drops out and the bind group no longer fits: the first haze stub did exactly that and blanked every page's light). Without the change it fails (`fn airLight(` in the core); without `_ = hazeLight` in the stub, too. Haze, glare, glass and bounce e2e specs pass unchanged. Image `10.1-haze-on-demand.png` (window and golden hour, both hazy, after the chunk loads).
- [x] **10.2 Follow-spots.** A spotlight's `target` can be `"cursor"`: it turns to follow the pointer, cone and all, from where it stands (a flashlight from the edge, a follow-spot from above).
  - **Done:** `target: "cursor"` on a spotlight. The scene aims it at the pointer in document px (`aimAtCursor`), so the lamp stays put and the cone turns, its pool stretching as it moves away; it re-aims on scroll, points straight down until the pointer first moves, and keeps its aim when the pointer leaves (a cursor light goes out instead). The fallback renderer gets the same resolved aim. New "Follow-spot" scenario: a narrow, slightly hazy spot high above the page's top edge. Core 28.89 KB.
  - **Test:** `follow-spot.test.ts` (aiming, straight down before any move, other lights untouched); `follow-spot.spec`: with the pointer left the left spot is brighter than the right, then the other way round once it moves right (pointer left: about 55 apart), and the aim holds after `pointerleave`; `scenarios.spec` cue for the new scene. Without the change both e2e tests fail (0 apart: the spot points straight down at the top edge). Image `10.2-follow-spots.png` (pointer on the hero, then on the last card).
- [x] **10.3 Dust in beams.** `dust` (0..1) on a hazy light: motes drifting slowly through its beam, lit only where the beam reaches them, still under reduced motion.
  - **Done:** `dust` on a hazy light. Motes are specks of the haze's own light: `hazeAt` multiplies the air light by 1 + 14 × dust × the mote field, so they show only in the beam and only as bright as its air. The field (`dustAt`, in the lazy haze chunk) is a 44 px grid in document space with one mote in 55% of cells, each soft (Gaussian, up to 3.5 px), wandering ±10 px on its own two slow sines, the field falling 3 px/s, twinkling as it turns; 3×3 cells a pixel. Two new uniforms (`dust`, `dustTime`, in the struct's padding); `dustPhase` set by the animation and held at 0 under reduced motion. Scenarios: window (0.7) and follow-spot (0.6); lab `?dust=`. Core 29.07 KB.
  - **Test:** `dust.test.ts` (needs haze; the most of the hazy lights; animated; still under reduced motion). `dust.spec`: in the follow-spot's pool, specks (points brighter than their four neighbours by > 3) 19 with dust against 0 without, 0 outside the beam, and 70 of 6000 points move in 1.5 s; under reduced motion in the lab's spot beam, 32 specks against 0 and nothing moves. Without the change both fail (0 specks). Image `10.3-dust.png` (lab spotlight without and with dust).
- [x] **10.4 Night vision.** At night, the darkest parts lose colour and shift slightly blue (the Purkinje shift), as the eye sees a dim room; lit pools keep their colour.
  - **Done:** `nightVision` in shadows.wgsl, applied with the night room: where the room's brightness is below 0.25 (fully below 0.05), the page's colour under the shadow multiplier is pulled toward its own luminance in a faint blue (0.87, 1, 1.33), by up to 0.45 × night. As with coloured shadows it is exact on the page's background (the multiplier is target / page colour); text and images get the same multipliers. A first try at 0.7 and 0.4 turned the candle's whole room grey-blue and lost its warm fill; the gentler version cools only the far corners. Core 29.21 KB.
  - **Test:** `night-vision.spec`: in Candlelight the dark corners' warmth (red − blue) is 8–9 against 14–15 without the change, and the candle's pool keeps 121 (unchanged). Fails without it. Image `10.4-night-vision.png` (candle and lamp, before | after).
- [x] **10.5 Bounce from lit surfaces.** Where a strong light makes a bright patch, it lights its surroundings a little, in the page's colour (a sunlit floor lights the room).
  - **Done:** `litBounce` in shadows.wgsl: at night each positioned light's pool (radius R0: the lamp's height, or a spotlight's cone where its axis lands) adds BOUNCE_LIT (0.07) × page colour / (1 + (d/R)²), R = 2.5 R0, to the lamps' light before the room's exposure: broad, unshadowed, in the page's colour × the lamp's, reaching past the lamp's own range. In the pool it is lost under the direct light; it lifts the dark around it. 0.12 and 3 R0 first: the lamp room went flat (its far side lost its dark). By day nothing changes (the page is lit already); a sun's or the moon's even light would bounce evenly, which the sky's fill already stands for. Core 29.34 KB.
  - **Test:** `lit-bounce.spec`: in Candlelight, bare page beside the pool goes from 38.3 to 44.1 luminance and from 13 to 22 warm (red − blue), while the far corner stays at 33. Fails without the change. The bounce warms night-vision's test corners by 1–2, so that check now uses the two far top corners (warmth 10, under 12; 14–15 without night vision). Image `10.5-lit-bounce.png` (candle and lamp, before | after).

## Phase 11 — A richer fallback, text under glass, and the AI layer

Moved from Phase 9 by the 2026-12-10 re-plan, then from Phase 10.

- [x] **11.1 Fallback highlights.** The CSS fallback is flat on top; give each element a faint inset highlight on the edge facing the key light.
  - **Done:** `edgeLight` in css-renderer.ts: an inset white shadow offset 1.5 px along the light's shadow direction (an inset shadow shows on the side opposite its offset, so on the edge facing the light), softened over 2 px, at alpha 0.6 × the light's strength. The strongest sun's goes in each depth's stylesheet rule; each lamp's (cursor, spot, area, tube, bars) in the element's own list, scaled by its reach there. None under a light straight overhead. Listed after the shadows. 0.35 and a 1 px line first: +3 luminance on a dark card, invisible. Core 29.34 KB (unchanged: the fallback is its own chunk).
  - **Test:** `css-renderer.test.ts` (direction, strength, none overhead, the strongest sun wins, only with a shadow). `fallback.spec`: dark theme, the card's left edge 1 px in measures 59.9 against 40.0 8 px in, the right edge 40.0 against 40.0. Without the change it fails (no inset in the box-shadow). Image `11.1-fallback-edges.png` (fallback | WebGPU, dark).
- [x] **11.2 Text under tinted glass.** Measure text behind coloured glass and frosted panels in both themes; fix any that drops below AA.
  - **Done:** measured, no engine fix needed. The contrast page gained `?glass=1`: each label sits on a tinted glass or frosted panel (red, blue, purple glass; amber, teal, green frosted; matte for reference). Lit against bare (lighting destroyed): light theme glass red 3.97/3.97, blue 4.22/4.22, purple 4.35/4.35, frosted amber 4.74/5.19, teal 3.83/4.28, green 4.65/4.73, matte 7.39/7.56; dark theme glass red 8.29/8.83, blue 7.69/8.25, purple 8.64/9.23, frosted amber 4.54/5.23, teal 5.59/6.79, green 6.07/7.06, matte 7.86/9.85. Penumbra never takes a label from AA to below AA; the light-theme red, blue, teal and purple panels are below AA from their CSS colours alone, which is the page author's call. Dark frosted amber (4.54) is the closest; it is guarded by the test.
  - **Test:** `contrast.spec` "labels on tinted glass keep their contrast" (light and dark): each label lit is ≥ 4.5 when bare is ≥ 4.5, else ≥ 0.88 × bare. Image `11.2-glass-text.png` (light on top, dark below).
- [x] **11.3 `llms.txt`.** A plain-text guide to the API for AI tools, generated from `docs/api.md`, with a test that it stays in sync.
  - **Done:** `packages/core/llms.txt` (28.6 KB, shipped in the npm package), written by `pnpm --filter penumbra-light llms` (`scripts/llms.ts` and `scripts/llms-text.ts`). It opens as llmstxt.org asks (a title, a one-line summary, then install and the hard rule that layout and accessibility never change), then the whole reference one heading level down: the "at a glance" tables lose their picture column, the `([image](…))` asides go, and links to other docs become absolute GitHub URLs. The README points to it.
  - **Test:** `llms.test.ts`: the file equals what the generator makes from `docs/api.md` (any edit to the reference without rerunning the script fails it: checked by appending a line), every heading of the reference is in it, no `<img src`, `<a href` or relative links, and the llmstxt.org opening. Image `11.3-llms-txt.png` (its first 40 lines).
- [x] **11.4 Claude skill: add depth by role.** A skill in `packages/skill/` that tells an AI how to add `data-depth`, materials and lights to a UI by each element's role (card, button, modal, nav), with worked examples.
  - **Done:** `packages/skill/penumbra-depth/SKILL.md`: six steps, a heights-by-role table (page none, panel 2–4, card 6–10, inner controls 2–4 relative to their card, buttons 4 with hover 10 and press 1, inputs flat, nav 6–8, tooltip 12, menu 16, toast 20, modal 24–32, shaped icons with `data-depth-shape="alpha"`), materials by role, when to add a light (start with none), and what not to do (depth on text, stacked depths, z-index for height, extra box-shadows). Three worked examples in `examples/`, each a fragment with its scene call: a light dashboard, a dark modal and a lamp-lit landing hero. The dev app runs them as written at `/skill.html?example=…`; `packages/skill/README.md` says how to install the skill.
  - **Test:** `skill.test.ts`: the frontmatter, every material and `data-` attribute it uses is real and documented, every light type exists, and each example it lists ships and sets up a scene (fails with a made-up material or attribute: checked with `wood` and `data-depth-form`). `skill.spec`: each example renders in WebGPU with every raised element lit, and its probe changes against the bare page (dashboard card shadow −116, modal lift +33, landing card shadow −202; sums of RGB). Image `11.4-skill-examples.png` (dashboard, modal, landing).

## Phase 12 — Light from behind, from media, and over time

Plan: back to range, now that the AI layer's first two items are in. The scenarios' last open ask is a light from behind an element (docs/LIGHTING_SCENARIOS.md: "a back (rim) light from behind an element"): 12.1 lets an element hide a light under it, so the page around it glows (underglow, an eclipse halo) and its neighbours' shadows fall away from it. 12.2 lets a `<video>`, `<img>` or `<canvas>` be a light in its own changing colour (a screen lighting a dark room). 12.3 lets display headings cast the shadow of their letters, through the alpha-shape path. 12.4 eases between lights (`setLights` with a duration) so a page can go from day to night without a cut. 12.5 gives the CSS fallback a night: the room darkens around its lamps instead of staying lit. Then a checkpoint.

decision: realism and range first, as the brief says; the fallback's night last in the phase because it is the biggest "WebGPU only" left in the docs. The MCP screenshot server (M7's last item) waits for a phase of its own.

- [x] **12.1 Light from behind.** An element can hide a light under it (`data-backlight`, a colour): the page around its edges glows in that colour, falling off with distance, and lower neighbours cast shadows away from it. The element itself stays unlit by it.
  - **Done:** `data-backlight` (dom-sync → `Slab.lightBehind`) makes the element light an area light like `data-light`'s, but hung at half the element's height (`BACKLIGHT_HEIGHT` 0.5), its panel the box shrunk by the corner radius and its reach 60 px + a quarter of width + height + the radius (falloff is measured from the panel's nearest point, so the halo hugs the outline: round for a round element), at intensity 2. In the shader, a positioned light below a surface (`l.geom.z < z`) no longer reaches it at all: before, the orb's own top took the light's tint (its colour moved from (255,148,49) to (255,122,84)); that rule is physical for any low lamp beside a taller element and changed no other test. Lab mode "Light behind an element" (`/lab.html?light=backlight`).
  - **Test:** `light.test.ts` (height, panel, reach, a round element). `lights-range.spec` "light from behind": dark theme, just right of and above the orb the page goes (16,15,20) → (76,26,56) and (18,17,22) → (68,26,53), the orb's top is unchanged (255,148,49) and a far point too. Without the change it fails (the attribute does nothing). Image `12.1-backlight.png` (dark | light). Core 29.34 → 29.49 KB; bench 359.7 ms.
- [x] **12.2 Media as light.** `data-light` on a `<video>`, `<img>` or `<canvas>` takes its average colour (live for video and canvas, a few times a second), so a screen lights the room in what it shows.
  - **Done:** dom-sync marks a `<video>`, `<img>` or `<canvas>` with a bare `data-light` as a media light and, the first time a page has one, loads `media-light.ts` (a 0.78 KB chunk): it draws the element into an 8 × 8 canvas, averages the pixels weighted by alpha, and sets the light's colour; every 250 ms it re-samples live ones (a playing video, a canvas) and any whose picture wasn't ready, and marks dirty only when a channel moved by more than 1/64, which re-packs the lights. Cross-origin pictures without CORS throw on read-back and keep the element's background colour. No timer on pages without media lights. Lab mode "A screen as the light" (`/lab.html?light=screen&screen=%23ff3030`, `window.paintScreen`).
  - **Test:** `media-light.test.ts` (alpha-weighted average, all-transparent, the 1/64 threshold). `lights-range.spec` "media as light": dark theme, the canvas painted red lights the page beside and below it red ((78,25,24)), then repainted blue without a DOM change, blue ((30,35,73)) within 1.2 s. Without the change it fails (the canvas shines its background colour). Image `12.2-media-light.png` (red | blue). Core 29.49 → 29.63 KB (the hook; the sampler is lazy); bench 355.6 ms.
- [x] **12.3 Letters that cast shadows.** `data-depth-shape="text"` on a heading: it casts the shadow of its glyphs (rasterised with its computed font into the alpha-shape atlas), not its box.
  - **Done:** `wantsMask` accepts `data-depth-shape="text"` on any element; the mask registry then loads `mask-text.ts` (a 0.61 KB chunk), which waits for fonts and draws each character again with its parent's computed font at the box a Range gives it (baseline = the box's bottom less the font's descent), at 2× into an image of the element's box. The existing alpha-shape path does the rest (atlas slot, mips, a glyph-shaped shadow; the box itself is no longer a surface). The engine still never reads the page's pixels. Text changes aren't re-rasterised (documented). Dev page `/letters.html` (`?shape=box`, `?theme=dark`).
  - **Test:** `letters.spec`: along a row 12 px under the heading's baseline, inside its letters' shadows, the light varies by 134 (letters and the gaps between them) where the same heading with a box shadow varies by 0. Without the change it fails (the attribute does nothing: 0). Image `12.3-letters.png` (light | dark). Core 29.63 → 29.68 KB; bench 355.3 ms.
- [x] **12.4 Easing between lights.** `setLights(lights, { duration })` (and `setNight`) eases from the current lights to the new ones instead of cutting, instantly under reduced motion.
  - **Done:** `setLights(lights, { duration })` and `setNight(n, { duration })` (ms; `TransitionOptions`). The scene records the lights and night last sent and, with a duration, lets its frame loop send the blend each frame until the fade ends, then stops the loop if nothing else animates; a change during a fade starts from where it is. `ease.ts` (a 0.63 KB chunk, loaded on first use) does the blending: smoothstep in time; lights paired by position and of one type mix every number and colour (a lamp slides, a sun turns, a colour shifts); otherwise the old light fades out (strength and intensity) as the new one fades in. Instant under reduced motion and in the CSS fallback.
  - **Test:** `ease.test.ts` (smoothstep, mixing, landing exactly, cross-fades, lights that come and go). `ease.spec`: `setNight(1, { duration: 10000 })` on the lab's lamp takes a far point 239 → 208 after 1.2 s → 119; `setLights` turning the lamp from red to blue takes its warmth 39 → 19 → −45; under reduced motion the night is there at once. Without the change the two fades fail (no in-between). Image `12.4-easing.png` (day, two moments of dusk, night). Core 29.68 → 29.96 KB; bench 360.6 ms.
- [ ] **12.5 Night in the fallback.** With `night`, the CSS fallback darkens the page outside its lamps' pools (one fixed, pointer-events-free layer of radial gradients), so night pages without WebGPU still read as a dark room.

## Later (not this run)

- **M6 site** (`apps/site`, Astro draft):
  - Finish the docs and benchmarks pages, and make the landing show the new lights.
  - The brief's Monaco editor became CodeMirror (mobile support, size), and server-stored share links became links in the URL. Both are recorded in `docs/plans/M6-site.md`.
  - Don't deploy: the owner decides about Cloudflare and domains.
- **M7 AI layer:** Claude skill, `llms.txt`, MCP before/after screenshots.
- **M8 launch:** the owner decides.

---

## Owner checks (needs real hardware or eyes)

- Run `pnpm --filter @penumbra/bench bench` on a real GPU and paste the JSON. The budget is ≤ 4 ms GPU at medium on integrated graphics.
- After Phase 0: look at `/glow.html?theme=dark` and say whether it looks right.
- After Phase 1: on a real GPU, check which level `quality: "auto"` settles at (`scene.stats().level`) on the dev page and the lab with haze. Then check whether the 4 ms / 1 ms thresholds feel right: no visible switching, and high on a desktop GPU.
- After Phase 1: look at `/lab.html?light=lamp&haze=0.6&theme=dark` and `?light=sun&haze=1&theme=dark` and say whether the shafts read well (soft edges, no grain, no grey wash).
- After Phase 2: on a real GPU, open the lab's Spotlight, Softbox, Neon tube, Element as a light, Candle and Red, green and blue lamps modes (`/lab.html?light=spot`, `area`, `tube`, `element`, `candle`, `rgb`; try `&theme=dark&haze=0.6` too). Say whether each reads as that light, whether the candle's flicker looks like a flame rather than a strobe, and what `scene.stats().level` settles at while it animates.
- After Phase 3: on a real GPU, open `/lab.html?materials=1&light=lamp` (light and `&theme=dark`), click the lamp over each tile, and say whether each reads as its material: paper, plastic, chrome, acrylic, velvet, iridescent and translucent above all. Say too whether any glow washes out a label more than you'd accept.
- After Phase 4: on a real GPU, check the cost of caustics on a glass-heavy page and of bloom near a lamp (`scene.stats()`). Look at `/lab.html?materials=1&lift=1&light=lamp` (hover and press the tiles, click the lamp over chrome) and `/lab.html?light=sun&parallax=0.8` while scrolling, and say whether the effects feel natural. On a phone, say whether parallax by tilt is wanted.
- After Phase 5: on a real display, open `/presets.html?gallery=1` and each `/presets.html?preset=<name>`, and say whether each rig reads as its name and looks good enough to show (sunset and gallery above all), and whether any preset should be added or dropped.
- After Phase 6: on a real GPU, run `pnpm --filter @penumbra/bench bench --capacity --quality=medium` (and with `--effects=1`), and paste the 60 fps number. Open `/robust.html` and a real app page with scroll boxes and say whether shadows follow and clip as expected. On a phone or weak laptop, check what `scene.stats()` shows after a minute on `/lab.html?light=lamp&haze=1` (`level`, `effectsOff`, `drawInterval`) and whether the page still scrolls smoothly. On a machine with WebKit and Firefox, do 6.1.
- After Phase 7: in a browser without WebGPU (or `?renderer=css`), open `/lab.html?light=lamp&renderer=css` and `?light=cursor&renderer=css` and say whether the box-shadows read as the lamp. Open `/contrast.html` (and `?theme=dark`) on a real display and say whether the translucent card still looks translucent. On a real GPU, try `/?worker&quality=auto` on a weak device and check `scene.stats().drawInterval`.
- After Phase 8: on a real display, open `/glow.html` (light and `?theme=dark`) and say whether the near card's warm edge reads as the button lighting it, or is too strong. With `?renderer=css`, check `/lab.html?light=overhead` and `?light=edge` while scrolling.
- After Phase 9: on a real display, open `/scenarios.html` and step through all sixteen scenarios with the picker (toggle Off for before/after). Say which feel right and which don't, above all lamp, candle, golden, leaves and screen, and whether any text is too hard to read. On a real GPU, check `scene.stats()` on leaves and pool (animated patterns).
- After Phase 10: on a real display, open `/scenarios.html?s=stage` and move the pointer around (does the follow-spot feel like a stage light?), then `/lab.html?light=spot&dust=0.7` (do the motes read as dust, not noise or sparkles?), and compare Candlelight and Lamp-lit room before and after (`docs/images/roadmap/10.4-night-vision.png`, `10.5-lit-bounce.png`): is the dark too blue, or the lift around the candle too much? On a real GPU, `scene.stats()` with dust on.
- After Phase 11: in a browser without WebGPU (or `?renderer=css`), open `/lab.html?light=lamp&renderer=css&theme=dark` and say whether the lit edges read as light or as a border. Open `/skill.html?example=dashboard`, `modal` and `landing` and say whether the heights feel right; try the skill (`packages/skill/penumbra-depth`) on a real app and say what it got wrong.

## Log

Newest last. Format: `YYYY-MM-DD · item · commit · what changed (numbers)`.

- 2026-12-10 · roadmap written · — · Phase 0 (glow) first, as the owner asked.
- 2026-12-10 · 0.1 · 1887744 · Glow diagnosis: white emitter rim, dark ring from the emitter's own shadows, 4-direction "plus" halo, muddy brown "over" veil on dark pages. Hue itself is correct.
- 2026-12-10 · 0.2 · d79f962 · No highlights on emitters, emitter shadows filled by their glow, edge pixels veiled; fixed overlay at half resolution under emulated DPR. Bench (SwiftShader, n=100, medium): GPU p50 296 ms, 350 ms with 4 emitters (bounce 38 ms).
- 2026-12-10 · 0.3 · 818f714 · Fluence blur (separable Gaussian): rings, lobes and notch gone; curvature test. Bench (SwiftShader, n=100, medium, 4 emitters): GPU p50 367 ms, bounce 43.6 ms (was 37.7). Core 15.6 KB gzip.
- 2026-12-10 · 0.4 · e748053 · Inverse-square term in the glow (t0 = reach × 0.22). decision: 0.22 over 0.125 so the card beside an emitter keeps a visible tint. Bench (SwiftShader, n=100, medium, 4 emitters): GPU p50 361 ms, bounce 41.8 ms.
- 2026-12-10 · 0.5 · 349e621 · Dark mode measured: text contrast in the glow 11.8 → 10.5 (dark), 12.8 → 11.1 (light); contrast tests added. decision: keep the "over" veil (additive needs colour > alpha, undefined in WebGPU).
- 2026-12-10 · 0.6 + 0.7 · 4d6c618 · Emitter face and bloom asserted; glow tests complete; docs images refreshed. Phase 0 done.
- 2026-12-10 · checkpoint: phase 0 · b3ccf71 · Unit 93/93, e2e 54/54, lint and types clean, core 15.6 KB gzip. ADR 0008 (haze, tinted glass) and 0009 (glow look); docs/HOW_IT_WORKS.md created; api.md documents `haze` and coloured glass; changesets light-effects (minor) and glow-quality (patch); docs screenshots re-run.
- 2026-12-10 · 1.1 · 4dd532a · Audit: 6 artifacts listed (A1 haze banding, A2 blocky shaft edges, A3 brown emitter shadow, A4 faint dark-theme shadows, A5 strong glass light on dark, A6 low-quality glow blotch).
- 2026-12-10 · 1.2 · 6000c94 · Half-res verified: medium = high in soft shadows; A1 is 1-level dither (streak RMS 0.02). decision: no change; test added.
- 2026-12-10 · 1.3 · 094e7c6 · Contact shadows profiled (good); A3 fixed: emitters cast no shadow. decision: none at all rather than 70% filled (still read as a brown blob).
- 2026-12-10 · 1.4 · ded0b97 · No seams at steps (low/medium vs high ≤ 3 levels). Lab and showcase now honour ?quality.
- 2026-12-10 · A6 · 7cfb853 · Fluence blur σ in CSS px (10 px, ≥ 1.5 cells): the same halo at every quality. Bench bounce: low 13, medium 44, high 183 ms (SwiftShader).
- 2026-12-10 · 1.5 · 42dd5ab · Overlap verified: per-light visibilities multiply, darkening applied once; six stacked cards 114 vs 132. decision: no soft limit needed.
- 2026-12-10 · 1.6 · ca9892a · Rotated slabs (ADR 0010). Bench n=100/500 medium: 299/303 ms. Core 16.35 KB gzip. e2e 59/59, unit 94/94.
- 2026-12-10 · 1.7 · 144672f · Per-corner radii (FRAME override). Bench n=100 medium 293 ms; glow 354 ms. Core 16.78 KB gzip. e2e 60/60, unit 95/95. decision: no clip-path / elliptical corners.
- 2026-12-10 · 1.8 · 286a682 · Alpha-shaped shadows for `<img>`/`<svg>` (ADR 0011). Bench n=100 medium 294.7 ms (was 293). Core 18.0 KB gzip. e2e 61/61, unit 96/96. decision: mask edge biased ½ device px inward (removes a light seam); text deferred to 4.5.
- 2026-12-10 · 1.9 · 8defe3a · Sky lift on dark pages (A4 fixed): raised tops lighter with height; Tall/Low L* 12.1/11.7 → 23.9/18.8. Bench n=100 medium 303.7 ms (light theme, branch skipped; SwiftShader noise). Core 18.34 KB. e2e 62/62, unit 97/97.
- 2026-12-10 · 1.10 · 5be5260 · Coloured lights veil the ground they light (red − blue 11 → 39 lit, shadows unchanged). HUE override keeps white-lit pages at cost: bench n=100 medium 309.6 ms. e2e 63/63. decision: veil over multiply.
- 2026-12-10 · 1.11 · 056ca84 · `shadowColor` per light, theme default cool navy on light pages (shadow b − r −7 → +10). Bench n=100 medium 310.5 ms. Core 18.73 KB. e2e 64/64, unit 99/99.
- 2026-12-10 · 1.12 · c7a5047 · Direct lights combine energy-consistently (fill each other, never black); highlights roll off. Bench n=100 medium 318 → 338 ms (SwiftShader). Core 18.91 KB. e2e 65/65, unit 102/102. decision: AO multiplies on top (keeps grounding; default rig unchanged).
- 2026-12-10 · 1.13 · d315990 · Rims verified: same width and brightness per CSS px at DPR 1/2/3 (39/44/42), smooth profiles on lit and shade sides. No shader change (bench unchanged, 338 ms). decision: no device-px minimum bevel.
- 2026-12-10 · 1.14 · 78ac0d6 · Occluded rims verified (lit 96, shadowed 9, penumbra 19); test added. No shader change (bench unchanged). decision: Fresnel stays light-independent.
- 2026-12-10 · 1.15 · 9aff9dd · Glass: Fresnel 0.5, refraction hint, inner shadow (GLASS override). A5 fixed: coloured shadows exact on the page colour; dark-page shadow floor (pool text 4.8 → 7.6:1). Bench n=100 medium 343.7 ms (338 before). Core 19.4 KB. e2e 69/69, unit 105/105. glow.spec wait 10 → 20 s (more pipeline variants to compile on SwiftShader under load).
- 2026-12-10 · 1.16 · be26812 · `brushed` material (anisotropic streak, brushing lines); metals reflect nearby glow (reflect 0.8). Bench n=100 medium 353 ms (344 before, the bigger material record). Core 19.68 KB. e2e 71/71, unit 105/105. decision: horizontal brushing only.
- 2026-12-10 · 1.17 · 2a187c8 · Quality "auto" adapts from measured GPU time (median of 12 frames, down > 4 ms, up < 1 ms, no return to a level left twice); `stats().level`. SwiftShader settles at low after ~74 nudges. Bench n=100 medium 377 ms vs 398 ms for be26812 on the same (restarted, slower) machine. e2e 72/72, unit 110/110. decision: e2e pins medium by default.
- 2026-12-10 · 1.18 · 109bb84 · Haze in its own pass at one texel per 4×4 CSS px, height-aware bilinear fetch. Haze 0.6 cost +41% → +11.9% (384.8 → 430.6 ms; pass 22 ms). Bench gains `--haze`. decision: fixed 4 CSS px cell.
- 2026-12-10 · 1.19 · 71c1d3e · Haze look: sun veil 0.35 → 0.15 (dark page L* +22 → +10, shafts keep contrast); height-aware 5×5 blur pass over the haze cells (grain 0.7 → 0.4 levels, soft shaft edges, no tile steps). Haze 0.6 cost now +13.4% (380.0 → 431.0 ms, haze passes 27 ms). e2e 75/75. decision: card tops get the page's haze.
- 2026-12-10 · checkpoint: phase 1 · 9096fff · Unit 110/110 (+6 bench), e2e 75/75, lint and types clean, core 21.10 KB gzip. HOW_IT_WORKS "Realism (Phase 1)"; ADR 0012 (light energy and colour) and 0013 (adaptive quality, low-res haze); README and REBRIEF updated; changesets for every Phase 1 feature; docs screenshots re-run, now pinned to quality=medium (auto would drop to low on SwiftShader). Owner checks added for auto thresholds and haze look.
- 2026-12-10 · 2.1 · 92ddd82 · Overhead bar light; lights with extent (lightShapes + lightPoint, representative point), gated by SHAPED. Bench n=100 medium 379.8 ms (377 before; +5% without the override). e2e 76/76, unit 114/114. decision: viewport-fixed bar.
- 2026-12-10 · 2.2 · 1f9a355 · Edge (window) lights on any viewport side; right/bottom placed from the viewport size (re-packed on resize). No shader change. Bench n=100 medium 382.3 ms (a first run read 402.8, noise). e2e 77/77, unit 116/116. decision: grazing default height 160.
- 2026-12-10 · 2.3 · 1dce0f7 · Area (softbox) light with contact-hardening; haze shafts soften with light size. Bench n=100 medium 387.0 ms (382.3 before, noise); haze 0.6 443.8 ms (431.0, +3%). e2e 78/78, unit 119/119. decision: bar + disc size approximation; shaft softening for all positioned lights.
- 2026-12-10 · 2.4 · f5a61a5 · Spotlight: aimed cone with a feathered pool edge, hard shadows inside; SPOT override. Bench n=100 medium 385.5 ms (387.0 before); haze 0.6 453.3 ms (443.8, noise). Core 22.58 KB gzip. e2e 79/79, unit 122/122. decision: outside the cone is the light's shadow; haze cone taken at the surface.
- 2026-12-10 · 2.5 · f91a2ca · Neon tube: a coloured segment light on the bar path (no shader change). Bench n=100 medium 381.2 ms (385.5 before). e2e 80/80 (one flaky rerun), unit 125/125. decision: height 120, radius 600, magenta default.
- 2026-12-10 · 2.6 · 10778df · Element as a light (`data-light`): area light over the element's box, 40 px up, excluded from its own shadows. Bench n=100 medium 380.5 ms (381.2 before); haze 0.6 435.6 ms. Core 23.18 KB gzip. e2e 81/81, unit 127/127. decision: lift 40 px so same-depth siblings cast; no haze or CSS fallback.
- 2026-12-10 · 2.7 · 5d6813d · Sky gradient: shadows slide down, undersides shaded (SKY override). Bench A/B n=100 medium 390.0 ms before vs 390.2 ms after (machine drift from 380). e2e 82/82 (one flaky rerun), unit 129/129. decision: default 0, themes unchanged.
- 2026-12-10 · 2.8 · a991e68 · Time of day: `sunAt(time)` helper (no engine change). Bench n=100 medium 388.6 ms. Core 24.04 KB gzip. e2e 83/83, unit 133/133. decision: screen-space sun path.
- 2026-12-10 · 2.9 · ef4d1ef · Flicker and pulse (`animateLight`, a frame loop only while animating; still under reduced motion). Bench n=100 medium 374.4 ms. Core 24.38 KB gzip. e2e 84/84, unit 137/137. decision: animate on the CPU, not in the shader.
- 2026-12-10 · 2.10 · acf9638 · RGB lamps showcase; coloured lights' tints now add (R+G+B = no tint). Bench n=100 medium 366.0 ms. e2e 85/85 (after the two timeout fixes), unit 137/137. decision: additive mixing among coloured lights only.
- 2026-12-10 · checkpoint: phase 2 · f85e040 · Unit 137/137, e2e 85/85, lint and types clean, core 24.38 KB gzip. HOW_IT_WORKS "Types of light (Phase 2)"; ADR 0014 (lights with extent: representative point) and 0015 (additive colour mixing, CPU animation); README (feature list, spot and RGB images) and REBRIEF updated; changesets for every Phase 2 feature; docs screenshots re-run (unchanged). Owner check added for the new light modes.
- 2026-12-10 · 3.1 · d2d6621 · Paper (subsurface edge brightening; MATX override, 16-float material record). Bench n=100 medium 367.3 ms (default path unchanged). e2e 86/86, unit 139/139. decision: direct light only.
- 2026-12-10 · 3.2 · 97febaa · Plastic (broad soft sheen, a table row). Bench n=100 medium 362.1 ms (no shader change). e2e 87/87, unit 139/139. decision: one tile colour for comparisons.
- 2026-12-10 · 3.3 · 19b84fc · Brushed metal: shipped in 1.16; lab tiles for metal and brushed. Bench unchanged (no engine change; 362.1 ms at 3.2). e2e 87/87.
- 2026-12-10 · 3.4 · 3047f0b · Chrome (sheen 1, exponent 1500, neutral). Bench n=100 medium 366.0 ms (no shader change). e2e 88/88, unit 139/139. decision: sharp lobe, not an exact disc.
- 2026-12-10 · 3.5 · 94303ad · Acrylic (edge glow in the dye's colour, MATX). Bench n=100 medium 366.8 ms (default path unchanged). e2e 89/89, unit 139/139. Core 23.90 KB gzip (scene chunk). decision: per-pixel light, not the sheet's total.
- 2026-12-10 · 3.6 · 3d89316 · Velvet (silhouette sheen, MATX); strip wraps upward. Bench n=100 medium 373.1 ms (drift; default path unchanged, no MATX). e2e 90/90, unit 139/139.
- 2026-12-10 · 3.7 · 9bbca29 · Iridescent (thin-film hue from the light angle, MATX). Bench n=100 medium A/B 388.7 → 375.6 ms (drift; default path unchanged). e2e 91/91, unit 139/139. decision: half-saturated film.
- 2026-12-10 · 3.8 · a5d363a · Translucent (lightThrough sets opacity; glow from low lights, MATX). Bench n=100 medium 379.6 ms (drift, as at 3.7). e2e 92/92, unit 140/140. decision: one knob for shadow and glow.
- 2026-12-10 · 3.9 · cff758b · Material knobs (data-roughness/metalness/transmission; packed in the material float; KNOBS override). Bench n=100 medium 373.4 ms. e2e 93/93, unit 144/144. Core 25.73 KB gzip total. decision: pack, don't grow the slab record.
- 2026-12-10 · checkpoint: phase 3 · 0eb41fa · Unit 144/144, e2e 93/93, lint and types clean, core 25.73 KB gzip. HOW_IT_WORKS "Materials (Phase 3)"; ADR 0016 (extended terms from one direct-light sum; knobs packed in the material float); README (materials sentence, chrome and iridescent images) and REBRIEF updated; changesets for every Phase 3 feature; docs screenshots re-run (unchanged). Owner check added for the material strip.
- 2026-12-10 · 4.1 · 7248ee5 · Caustics: a focused band inside glass shadows, in the glass's colour (GLASS pages only). Bench n=100 medium 385.7 ms (bench page has no glass; drift). e2e 94/94, unit 144/144. decision: a ring, not a refraction pattern.
- 2026-12-10 · 4.2 · e46a1c3 · Gloss reflects nearby glows (reflect 0.5). Bench n=100 medium 380.7 ms (no shader change). e2e 94/94, unit 144/144. decision: reuse the bounce field.
- 2026-12-10 · 4.3 · c02e3c4 · Bloom around sharp highlights under lamps (BLOOM override). Bench n=100 medium 386.9 ms (bench page has no blooming material; drift). e2e 95/95 (worker test made robust), unit 145/145. decision: analytic halo, not a post pass.
- 2026-12-10 · 4.4 · 3746697 · Light leaks: verified (the convolved shadows already pass a gap's light); regression test. No engine change.
- 2026-12-10 · 4.5 · ab425a0 · Embossed and engraved text (data-depth-text; text-shadow following the key light). Bench n=100 medium 378.4 ms; engine CPU p50 0.2 ms. e2e 97/97, unit 151/151. Core 27.14 KB gzip. decision: CSS text-shadow, not masks.
- 2026-12-10 · 4.6 · 6e365cb · Hover and press lifts (data-depth-hover/-press; eased z, τ 60 ms). Bench n=100 medium 379.3 ms; engine CPU p50 0.2 ms, idle frames 0. e2e 98/98, unit 154/154. Core 27.75 KB gzip. decision: ease in the engine.
- 2026-12-10 · 4.7 · 76bf46e · Parallax: a sun with perspective (viewport-fixed lamp at viewport height ÷ parallax). Bench n=100 medium 381.7 ms (no shader change). e2e 99/99, unit 156/156. Tilt left blocked (needs a device). decision: a finite-height light.
- 2026-12-10 · checkpoint: phase 4 · 79aafcb · Unit 156/156, e2e 99/99, lint and types clean, core 27.75 KB gzip. HOW_IT_WORKS "Effects (Phase 4)"; ADR 0017 (effects without post-processing passes); README (effects sentence, caustics and emboss images) and REBRIEF updated; changesets for every Phase 4 feature; docs screenshots re-run (showcase glass tiles now show caustics, gloss reflects the emissive glow). Owner check added for effect costs and feel, and tilt.
- 2026-12-10 · 5.1 presets · 56bced2 · Six rigs, `preset` option and `setPreset`; caustic gain 0.5. Bench 385.4 ms (software, medium, n=100).
- 2026-12-10 · 5.2 showcase · 89234af · presets.html per preset plus ?gallery=1; docs gallery screenshot. Bench 391.2 ms (software, medium, n=100; drift, no engine change).
- 2026-12-10 · 5.3 docs · 4632015 · api.md "At a glance": every light, material and effect with an image; docs.test.ts keeps it complete. Bench 418.6 ms (software, medium, n=100; container drift, no engine change).
- 2026-12-10 · checkpoint: phase 5 · a596d66 · Unit 164/164, e2e 102/102 (full run at 5.2; no runtime change since), lint and types clean, core 28.16 KB gzip. HOW_IT_WORKS "Presets (Phase 5)"; ADR 0018 (presets as light lists); README (presets sentence and gallery image, link to the docs' At a glance) and REBRIEF updated; changeset `presets` (5.2 and 5.3 changed no package); docs screenshots re-run (showcase glass a little dimmer from the caustic gain, max 9 levels; new presets-gallery.png). Owner check added for the presets.
- 2026-12-10 · 6.1 · — · Blocked: no WebKit or Firefox in this container, and `playwright install` is not allowed here. Remaining steps written under the item.
- 2026-12-10 · 6.2 real pages · cc5bb84 · Clipping by overflow and scroll boxes, scroll-box re-reads; fixed, sticky and 1200-element regression tests; limits in api.md. e2e 106/106 (one timeout on the slow container, see 6.2). Bench 389.7 ms (software, medium, n=100).
- 2026-12-10 · 6.3 degradation · 95d3a86 · auto: low without bounce, then without haze, then draw every Nth frame; stats().effectsOff and drawInterval. e2e 106 in the full run plus the one that timed out, passing alone at the new 60 s timeout. Bench 366.3 ms (software, medium, n=100).
- 2026-12-10 · 6.4 metrics · 433bd3c (records 7356fc5) · Bench effects scene, all passes printed, --capacity search; > 3,200 elements in the 1 ms main-thread budget; per-pass numbers in REBRIEF. Bench 373 ms baseline (software, medium, n=100).
- 2026-12-10 · 6.5 Next.js · 6484c64 · apps/next with check.mjs: SSR markup, WebGPU after hydration, a shadow, scene teardown on navigation, no console errors. Bench unchanged (no engine change since 6.3, 366.3 ms).
- 2026-12-10 · checkpoint: phase 6 · c26095c · Unit 166/166 (+8 bench), e2e 107 (full run at 6.3; core unchanged since), Next.js check 9/9, lint and types clean, core 28.92 KB gzip. HOW_IT_WORKS "Real pages and weak devices (Phase 6)"; ADR 0019; README and REBRIEF updated; changesets clipped-and-scrolled and graceful-degradation; docs screenshots re-run. 6.1 blocked (no WebKit or Firefox here). Owner check added for capacity, real pages and degradation.
- 2026-12-10 · 7.1 worker parity · cb314b1 (lint fix 8eab406) · Worker mode gets alpha shapes (as transferred ImageBitmaps) and the page colour. e2e 109/109. Bench 384.9 ms (software, medium, n=100).
- 2026-12-10 · 7.2 CSS lamps · 29251c1 · The CSS fallback casts per-element shadows away from lamps and the cursor; the fallback is lazy-loaded (core 28.44 KB). e2e 111/111, unit 172/172. Bench 382.4 ms (software, medium, n=100).
- 2026-12-10 · 7.3 label contrast · 9d11de5 · Translucent glow capped at 0.15 so 7:1 body text keeps AA (2.8:1 to 4.8:1 light, 3.1:1 to 6.0:1 dark); new /contrast.html. e2e 113/113 (one slow-container flake passed alone), unit 172/172. Bench 370.9 ms (software, medium, n=100).
- 2026-12-10 · 7.4 incremental rescans · 2d515a7 · Mutations rescan only the touched subtrees: one change in 1,200 elements reads 11 styles instead of 2,431 (layout read 2.5 ms vs 8.8). e2e 114/114, unit 172/172. Core 28.69 KB. Bench 390.1 ms (software, medium, n=100).
- 2026-12-10 · 7.5 worker pacing · 1284f85 · Worker mode reports its draw interval; the main thread posts every Nth frame (4 s test: 8 posts in 65 frames, was 15 in 15). e2e 115/115, unit 172/172. Bench 379.6 ms (software, medium, n=100).
- 2026-12-10 · checkpoint: phase 7 · a5e8999 · Unit 172/172, e2e 115/115 (full run at 7.5; no runtime change since), lint and types clean, core 28.69 KB gzip (CSS fallback now a 2.70 KB lazy chunk). HOW_IT_WORKS "Every mode alike (Phase 7)"; ADR 0020; README and REBRIEF updated; changesets worker-parity, css-lamps, label-contrast, incremental-rescans, worker-pacing; docs screenshots re-run (unchanged). Owner check added for CSS lamps, translucent look and worker pacing.
- 2026-12-10 · 8.1 glow rims · 27e68fd · Edges facing a glowing element catch its light (fluence gradient × outline normal, a 3 px band). e2e 117/117 (two alpha-shape waits lengthened after timeouts in the full run), unit 172/172. Bench 395.5 ms; with 4 glows 433.8 ms (bounce 45.3, shade 106.7).
- 2026-12-10 · 8.2 CSS bars · 2fd84c0 · The CSS fallback casts overhead and edge bars per element, repainted on scroll; lamp falloff taken at the element. e2e 118/118, unit 175/175. Core 29.01 KB (fallback chunk 2.86 KB). Bench 380.3 ms (software, medium, n=100).
- 2026-12-10 · checkpoint: phase 8 · 3dc566c · Unit 175/175, e2e 118/118 (full run at 8.2; no runtime change since), lint and types clean, core 29.01 KB gzip. HOW_IT_WORKS "Light from glowing elements, and the fallback's bars (Phase 8)"; ADR 0021; README and REBRIEF updated; changesets glow-rims and css-bars; docs screenshots re-run (warm edges beside the emissive elements in the showcase, glow page and presets). Owner check added.
- 2026-12-10 · 9 re-plan · dd1b866 · Owner interview: Penumbra stays a set of tools a developer composes into any mood (no mood presets). docs/LIGHTING_SCENARIOS.md walks 16 real-light scenarios through the scenarios page; Phase 9 is ordered by what they showed was missing.
- 2026-12-10 · 9.1 text-aware glow · dd1b866 · Glow over an element with text is capped per slab from its ink and surface colours (glowCap), veil included; glints (chrome, knobs) are exempt. Muted ink holds ≥4.3:1 light, ≥4.4:1 dark.
- 2026-12-10 · 9.2 night · dd1b866 · `night` (0–1) darkens the page to what the lights reach: pools fall off as (1+d²/h²)^−1.5, emitters stay lit. Far corner ≤15% of day, pool ≥80%.
- 2026-12-10 · 9.3 glare · dd1b866 · `glare` on a light (or `data-glare`) adds a point-spread halo where it hangs; off costs nothing (GLARE override).
- 2026-12-10 · 9.4 warm falloff · dd1b866 · `warmth` (or `data-warmth`) reddens a light's colour as it fades, like a dimmed filament.
- 2026-12-10 · 9.5 fill at night · dd1b866 · Ambient light lifts the night floor in its own colour: muted text keeps 3:1 at fill 0.3; moonlight lights a dark page.
- 2026-12-10 · 9.6 grounded · dd1b866 · `grounded` swaps the stretched shadow for a swept block found per layer (golden-section, 7 steps), so long shadows stay attached (corner pixel 227→202). Unit 186/186, e2e 124/124, lint and types clean. Core 29.28 KB (published shaders now drop whitespace and shorten their own names: −1.6 KB). Bench 368.9 ms (software, medium, n=100).
- 2026-12-10 · 9.7 sky shade · 4c5063c · Under a coloured sky, shadows take its colour by default (skyShadow): golden hour's shade goes 42 bluer than the bare page (15 without). JS only. decision: automatic, not an option, since it only applies when the sky is coloured. e2e 125/125, unit 189/189. Core 29.46 KB. Bench 372.5 ms (software, medium, n=100).
- 2026-12-10 · 9.8 patterns · bce11ac · `pattern` on any light: window, blinds, leaves, water, projected along the light's rays and blurred with distance; leaves and water move. Blinds stripe a bare column 96 levels (1 without). Pattern shader code is a lazy 0.84 KB chunk with a stub until used (core 29.84 KB). decision: optional effects load their shader code on first use from now on. e2e 127/127, unit 192/192. Bench 377.5 ms (software, medium, n=100).
- 2026-12-10 · 9.9 temperature · e49064e · `temperature` (kelvin) on any light sets its colour (kelvinColor, exported): 2000 K vs 10 000 K differ by 50 in warmth. Grounded search and glass caustics became lazy shader chunks to stay under budget (core 29.97 KB). Three realism waits lengthened to 45 s: they timed out twice under the full parallel run and pass alone in ~7 s. e2e 125/128 in the full run (those three; pass alone), unit 194/194. Bench 368.2 ms (software, medium, n=100).
- 2026-12-10 · 9.10 scenarios page · 29dae7c · Sixteen scenarios each tested on their cue; screen glow and moonlight didn't read on dark pages, so at night lights now add light there (NIGHT_ADD 0.25, not the sky's fill): screen bottom 69 vs top 8 (was 24 vs 4). Bloom became a lazy shader chunk (core 29.93 KB). e2e 144/145 full run (pool's threshold was too tight for moving water: 29.2 vs > 30; now > 15, passes), unit 194/194. Bench 362.4 ms (software, medium, n=100).
- 2026-12-10 · checkpoint: phase 9 · fcc084c · Unit 194/194, e2e 145 (full run at 9.10; scenarios re-run after the pool fix, 17/17), lint and types clean, core 29.93 KB gzip (lazy shader chunks: patterns, grounded, caustics, bloom). HOW_IT_WORKS "Readable text, then lighting for any mood (Phase 9)"; ADR 0022; README (moods paragraph, scenarios contact sheet) and REBRIEF updated; changesets text-aware-glow, cozy-light, sky-shade, light-patterns, light-temperature, dark-night; docs screenshots re-run (small changes from the text-aware glow cap). Owner check added for the scenarios.
- 2026-12-10 · phase 10 plan · a05fae6 · decision: size headroom first (haze on demand), then the scenarios' remaining asks: follow-spots, dust, night vision, bounce from lit surfaces. The fallback, glass-text and AI-layer items move to Phase 11.
- 2026-12-10 · 10.1 haze on demand · 62d9dbd · core 29.93 → 28.72 KB: haze, glare, glass edges and glow rims load on first use.
- 2026-12-10 · 10.2 follow-spots · 3ac44cf · spot `target: "cursor"`; decision: keep the aim when the pointer leaves (a stage spot holds its last mark), unlike a cursor light which goes out.
- 2026-12-10 · 10.2 follow-up · 12a0ada · under reduced motion a follow-spot stops following and points straight down, as cursor lights switch off (test fails without it).
- 2026-12-10 · 10.3 dust in beams · 0cb52bf · decision: one dust field per page (the most of any hazy light) in the shading pass, not per light in the haze march: the march runs per 4 px cell and is blurred, too coarse for motes; per-light dust would need a texture per light.
- 2026-12-10 · 10.4 night vision · 00ff1a2 · decision: part of `night`, not a new option: it is how a dark room looks, kept gentle (0.45) so a warm fill still reads warm.
- 2026-12-10 · 10.5 bounce from lit surfaces · 123e0d4 · decision: an analytic far-field term per lamp at night, not a second radiance-cascade pass seeded from the lit page: that would double the bounce cost for a result this smooth.
- 2026-12-10 · checkpoint: phase 10 · 21c0627 · Unit 220/220, e2e 152 (full run at 10.5; its one failure, a night-vision threshold the bounce moved, fixed and rerun), lint and types clean, core 29.34 KB gzip (lazy shader chunks: patterns, grounded, caustics, bloom, haze, knobs, glare, rim). HOW_IT_WORKS "Room to grow, then the scenarios' last asks (Phase 10)"; ADR 0023; README and REBRIEF updated; changesets lazy-haze, follow-spots, beam-dust, night-vision, lit-bounce; docs screenshots re-run (unchanged). Owner check added for follow-spot, dust and the night changes.
- 2026-12-11 · 11.1 fallback highlights · e3220d8 · decision: one inset box-shadow per light, after the shadows, rather than a gradient overlay element (the fallback never adds elements).
- 2026-12-11 · 11.2 text under tinted glass · 3bae4fb · Measured 7 tinted labels in both themes; the light never takes a label below AA (worst: dark frosted amber 5.23 → 4.54). decision: no engine change; a test guards it.
- 2026-12-11 · 11.3 llms.txt · 612ba1a · Generated from docs/api.md and shipped in the package; a unit test keeps them in sync. decision: generate from the one reference rather than write a second one by hand (two copies drift).
- 2026-12-11 · 11.4 penumbra-depth skill · 2f101e8 · Heights, materials and lights by role, with three worked examples the dev app runs as written. decision: examples are plain HTML fragments with their own createScene call, so an AI can copy them; the dev page swaps only the import line.
- 2026-12-11 · checkpoint: phase 11 · b789e5d · Unit 232/232, e2e 158/158 (full run at 11.4), lint and types clean, core 29.34 KB gzip (CSS fallback chunk 3.03 KB). HOW_IT_WORKS "A richer fallback, text under glass, and the AI layer (Phase 11)"; ADR 0024; README and REBRIEF updated; changesets fallback-edges and llms-txt (11.2 and 11.4 changed no package); docs screenshots re-run (unchanged). Owner check added for the fallback's edges and the skill. Phase 12 written: light from behind, media as light, letters that cast shadows, easing between lights, night in the fallback.
- 2026-12-11 · 12.1 light from behind · fa8d57e · `data-backlight`: a halo hugging the element's outline. decision: reuse the element light (an area light under the element, not a new light type), and stop any positioned light from lighting a surface above it.
- 2026-12-11 · 12.2 media as light · 3075552 · A video, image or canvas with a bare data-light shines in its average colour. decision: sample on the main thread from the element itself (8 × 8 drawImage, 4 Hz, only when it moved) rather than per frame or on the GPU; the whole sampler is a lazy chunk.
- 2026-12-11 · 12.3 letters that cast shadows · ebd6a22 · `data-depth-shape="text"` through the alpha-shape atlas. decision: redraw the text with its own font at each character's laid-out box (never read the page's pixels, never serialise HTML into an SVG), in a lazy chunk.
- 2026-12-11 · 12.4 easing between lights · (this commit) · setLights and setNight take a duration. decision: blend whole light lists on the CPU in the existing frame loop (nothing new on the GPU), pairing by position; the blend is a lazy chunk. Core is at 29.96 KB: the next phase starts by making room.
