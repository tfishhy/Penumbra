# Penumbra — rebrief (state of the project)

Hand this file to any AI or person to explain what the product is and where it stands.
`PROJECT_BRIEF.md` is the original brief; `docs/decisions/` holds the architecture decision records (ADRs 0001–0013); `docs/api.md` is the API.

## What it is

**Penumbra** (npm name `penumbra-light`, not published yet) is a WebGPU lighting engine for ordinary HTML.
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
- **Progress tracker:** `docs/LIGHTING_ROADMAP.md`. Its checkboxes and Log are the live state of the lighting work.
- **Site draft** (`apps/site`, Astro):
  - a landing page lit by the engine, with a lights on/off switch;
  - a CodeMirror playground with share links in the URL;
  - deliberately not deployed. No Cloudflare.

## How to run it locally

```sh
pnpm install
pnpm --filter penumbra-light build   # the site and the bench use the built package
pnpm dev                             # http://localhost:5173
```

Pages on the dev server (`pnpm dev`):
- `/lab.html`: **Light lab** with the newest lighting.
  - Pick Cursor, Lamp (click to move it) or Sun.
  - Drag the Haze slider.
  - See the red and blue glass cast coloured light.
  - URL parameters: `?light=lamp&haze=1&theme=dark`.
- `/showcase.html`: materials next to plain CSS shadows.
- `/glow.html`: bounce light.
- `/`: the dev page.

The site draft runs with `pnpm --filter @penumbra/site dev`. Use Chrome or Edge, which have WebGPU.

## Open items

- **Real-hardware numbers.** Run `pnpm --filter @penumbra/bench bench` (headed) on a real GPU. The budget is ≤ 4 ms GPU at "medium" on integrated graphics.
- **New lighting work in progress:**
  - **emitter rim light:** glowing elements catch the rims of nearby elements, using the gradient of the bounce fluence;
  - more ideas: a time-of-day sun, coloured shadow tint (cool shadows under warm light), caustics at glass edges.
- **M6 (site):** the draft exists; deploying is the owner's decision.
- **M7 (AI layer):**
  - a Claude skill that adds depth to UI components by their role;
  - `llms.txt`;
  - an MCP server that renders a page and returns before/after screenshots.
- **M8 (launch):** demo video, posts, write-up. The owner decides when.
- **Owner decisions:**
  - publish to npm (add the `NPM_TOKEN` secret);
  - the package name `penumbra-light`;
  - whether to keep the GitHub Pages workflow;
  - stale `ci-webgpu-probe*` branches can be deleted.
