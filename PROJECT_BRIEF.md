# Project Brief — WebGPU Depth & Lighting Engine for Web UI

> Working name: **Penumbra** (placeholder — check npm / domain availability before committing).
> Owner: Lucas (GitHub: `tfishhy`). This is a flagship, long-term portfolio project — not a weekend hack.
> Treat this file as the source of truth for vision, architecture and milestones. Read it fully before writing code.

---

## 1. The pitch

A real-time lighting engine for normal HTML interfaces. Developers give elements a **height**, a **material** and place **lights**; the engine renders physically-plausible **cast shadows, contact shadows / ambient occlusion, edge highlights, specular sheen and bounced light** on top of the live DOM using **WebGPU** — while the page stays real HTML (text selection, clicks, accessibility, SEO all untouched).

One-liner: **"Real lighting for the web. Your UI, with depth."**

What makes it different from existing "glow card" / "spotlight" component libraries (Aceternity UI, Magic UI) and shadow generators (Josh Comeau, smooth-shadow tools):

- Those are **per-component visual effects** faked with CSS. Shadows don't know about each other.
- This is a **scene**: every lit element is an occluder with a height. Shadows land *on whatever is underneath* (a badge shadows the card it sits on; a dropdown darkens the content it floats over). Emissive elements (a glowing button) **bounce coloured light onto neighbours**. Materials change how light behaves.
- Ships as a **library + live playground + .com site + AI skill/MCP**, i.e. a real developer product.

## 2. Goals

1. A technically deep, polished, **publicly shipped** open-source project that stands up on a big-tech SWE resume.
2. Real adoption signals: npm downloads, GitHub stars, sites using it.
3. Measurable performance with published benchmarks.
4. A showcase site that *is* the demo (the site is lit by the engine).

### Non-goals (for v1)

- Not a general 3D engine. No meshes, no Three.js scene graph. Scope is **2.5D UI**: rounded-rect slabs at heights.
- Not reading DOM pixels (impossible/expensive). Element colours come from computed styles or explicit attributes.
- No server-side rendering of lighting.

## 3. Core concepts (public mental model)

| Concept | Meaning |
|---|---|
| **Surface** | The page background at height 0. |
| **Lit element** | A DOM element registered with the engine. Becomes a rounded-rect slab: position/size/radius from layout, `z` height from the user. |
| **Height (`z`)** | Elevation in px-ish units. Higher = longer, softer, fainter shadow. |
| **Material** | `matte`, `gloss`, `metal`, `glass`, `frosted`, `emissive`. Controls specular, edge highlight, transmission, emission. |
| **Light** | `directional` (sun), `point`, `area`, `cursor` (follows pointer), `ambient`. Multiple allowed. |
| **Emission** | An element can emit coloured light that bounces onto neighbours (GI). |

## 4. Architecture

### 4.1 Rendering approach (the key idea): heightfield + SDF

1. **Scene build (CPU):** Read layout of registered elements → array of `{ rect, radius, z, material, albedo, emission }` in **document space** (so scrolling only changes a uniform offset, not the scene).
2. **Heightfield pass (GPU):** Rasterise all slabs into a low-res texture storing, per pixel, the **top-most height**, plus material/albedo IDs. Rounded rects via analytic SDF (Inigo Quilez rounded-box SDF).
3. **Shadow pass (GPU, compute):** For each pixel, march toward each light through the heightfield (or analytically against nearby slab SDFs via tile binning) → **soft shadows with correct penumbra** that only darken surfaces *lower* than the occluder. Contact shadow / AO from local height differences.
4. **Lighting pass:** Combine lights + materials → edge highlights (normal from SDF gradient + bevel profile), specular sheen, Fresnel-ish rim for glass.
5. **GI pass (later milestone):** **Radiance cascades** (2D/2.5D) seeded from emissive elements for bounced coloured light. This is the advanced, interview-worthy part.
6. **Composite:** Full-viewport canvas over the page with `pointer-events: none`:
   - a darkening layer (`mix-blend-mode: multiply`) for shadows/AO,
   - a lightening layer (`screen` / `plus-lighter`) for highlights, specular and bounce.
   Text inside a shadowed card gets shadowed too — physically correct.

Render lighting at **reduced resolution** (shadows are low-frequency) and upsample with an edge-aware / bilateral filter using the full-res heightfield. Optional temporal accumulation for GI.

### 4.2 Layout sync (the hard systems problem)

- Registration via `data-depth` attributes / CSS custom properties / React component.
- `ResizeObserver` + `MutationObserver` + `IntersectionObserver` to mark elements **dirty** and cull off-screen ones; batch all `getBoundingClientRect` reads in one rAF step (no layout thrash: read phase then GPU upload, never interleaved with DOM writes).
- Animated/transformed elements: opt-in `data-depth-animated` → polled per frame.
- Scroll: update a uniform, not the scene. Handle nested scroll containers (later).
- Upload only changed slabs to the GPU storage buffer.

### 4.3 Threading

- Layout must be read on the main thread. Rendering can move to a **Worker with OffscreenCanvas**.
- Data transfer: `postMessage` with transferable buffers by default. **SharedArrayBuffer** fast path only when the host page is cross-origin isolated (COOP/COEP) — never require it, since that's a big ask for library users.
- **Rust → WASM** for scene preprocessing (binning/BVH) is a *candidate*, adopted **only if profiling shows a JS bottleneck**. Record the decision in an ADR either way.

### 4.4 Fallbacks & accessibility

- No WebGPU → **CSS fallback**: layered `box-shadow` derived from the same light + height model (consistent direction, elevation-scaled blur). Feature-detect, never break the page.
- `prefers-reduced-motion` → static lights, no cursor tracking / animation.
- `prefers-contrast: more` → reduce or disable effect.
- Dark mode light presets.
- Engine must never affect hit-testing, focus order, or layout.

### 4.5 Public API (draft — refine in M5, then freeze)

```html
<div class="card" data-depth="8" data-material="gloss">…</div>
<button data-depth="4" data-material="emissive" data-emission="#7c5cff">Buy</button>
```

```ts
import { createScene } from "penumbra";

const scene = createScene({
  root: document.body,
  lights: [
    { type: "directional", angle: 135, elevation: 40, softness: 0.6 },
    { type: "cursor", color: "#fff", intensity: 0.4, radius: 300 },
  ],
  quality: "auto", // "low" | "medium" | "high" | "auto"
});
scene.destroy();
```

```tsx
<DepthProvider lights={…}>
  <Depth z={8} material="glass">…</Depth>
</DepthProvider>
```

CSS-first (`data-*` / custom properties) keeps it framework-agnostic and makes the AI skill's job simple (it edits markup/CSS, not engine code).

## 5. Tech stack

- **Language:** TypeScript (strict). WGSL shaders. Rust/WASM only if justified (see 4.3).
- **GPU:** WebGPU (render + compute), GPU timestamp queries for profiling.
- **Repo:** pnpm workspaces + Turborepo monorepo.
- **Build:** Vite (playground/dev), tsup or Vite library mode (packages).
- **Testing:** Vitest (unit: SDF math, layout diffing, API), **Playwright visual regression** (screenshot diffs across Chromium / WebKit / Firefox), perf benchmarks in CI with budgets.
- **Releases:** Changesets → npm. GitHub Actions CI.
- **Site:** SvelteKit or Astro on **Cloudflare Pages**; playground with **Monaco editor**; shareable playground links stored in **Cloudflare D1/KV** via Workers.
- **AI:** Claude skill, `llms.txt`, MCP server (Playwright-driven before/after screenshots).

## 6. Repo layout (target)

```
/packages
  /core        engine: scene, layout sync, WebGPU pipeline, WGSL shaders
  /fallback    CSS box-shadow fallback from the same model
  /react       <DepthProvider>, <Depth>, hooks
  /mcp         MCP server (render/preview/apply)
/apps
  /site        the .com: landing, docs, benchmarks
  /playground  Monaco + live preview (may live inside site)
/skill         Claude skill (SKILL.md + references)
/bench         benchmark pages + harness
/docs/decisions  ADRs (architecture decision records)
```

## 7. Milestones (each has an exit criterion — don't skip ahead)

**M0 — Foundations.** Monorepo, TS strict, lint/format, Vite dev page, CI running tests. *Exit:* `pnpm dev` shows a blank WebGPU canvas over an HTML page; CI green.

**M1 — Static shadows prototype.** Hard-coded slabs → heightfield → one directional light → soft SDF shadows composited over real HTML cards. *Exit:* screenshots where a small badge visibly casts a shadow onto the card beneath it, and cards cast onto the background with height-dependent softness.

**M2 — Live DOM sync + perf harness.** Real elements via `data-depth`, scroll/resize/mutation/animation handling, dirty tracking, culling, half-res lighting + upsample. Benchmark page + GPU timestamps. *Exit:* 100 lit elements at 60fps on a mid laptop while scrolling; numbers recorded.

**M3 — Lighting model.** Point / area / cursor lights, contact AO, edge highlights, materials (matte/gloss/metal/glass/frosted), dark mode. *Exit:* material showcase page that looks clearly better than CSS shadows.

**M4 — Bounce light (GI).** Radiance cascades seeded from emissive elements. *Exit:* glowing button visibly tints neighbouring cards; within perf budget at "high" quality; degrades gracefully at lower qualities.

**M5 — Package v0.1.** API review & freeze, React bindings, CSS fallback, Worker/OffscreenCanvas path, bundle-size budget, docs, Changesets, **npm publish**. *Exit:* `npm i` into a fresh Vite/Next app works in < 5 lines.

**M6 — The .com.** Landing page lit by the engine; interactive playground (Monaco, share links); docs; benchmarks page; deployed on Cloudflare Pages with PR previews. *Exit:* public URL a recruiter can open and immediately "get it".

**M7 — AI layer.** Claude skill ("add depth to my UI": reads components, assigns heights/materials/lights by UI role, e.g. modal > dropdown > card > button), `llms.txt`, MCP server that renders a page with Playwright and returns before/after screenshots. *Exit:* skill transforms a sample shadcn-style app convincingly.

**M8 — Launch.** Demo video/GIFs, README with visuals, Show HN, r/webdev, X/Twitter, dev.to write-up ("How I built real-time lighting for HTML with WebGPU"). Track stars, downloads, sites using it.

**Stretch:** Figma plugin using the same engine; Svelte/Vue bindings; nested scroll containers; Rust/WASM path.

## 8. Performance budgets (enforce in CI where possible)

- Lighting frame cost ≤ **4 ms GPU** at "medium" on integrated graphics; never drop the page below 60fps on a mid laptop.
- Main-thread JS per frame ≤ **1 ms** when nothing changed (idle = near-zero work).
- Core bundle ≤ **~30 KB gzip** (excluding optional GI/worker chunks, which lazy-load).
- Graceful quality scaling (`auto` lowers resolution / disables GI on weak GPUs or mobile).

## 9. Metrics to track (for the resume)

- Max lit elements at 60fps per device class; GPU ms per pass (from timestamp queries).
- Bundle size.
- npm weekly downloads, GitHub stars, number of public sites using it.
- Browser coverage (WebGPU vs fallback share on the site via privacy-friendly analytics).

Target resume bullets (fill real numbers later):
- *Built an open-source WebGPU lighting engine rendering SDF soft shadows, ambient occlusion and radiance-cascade bounce lighting over live HTML, syncing DOM layout to GPU buffers at 60fps for N+ elements.*
- *Shipped as an npm library with React bindings, OffscreenCanvas worker rendering and a CSS fallback; Playwright visual-regression CI across 3 browser engines (X stars, Y weekly downloads).*
- *Built a Claude skill + MCP server that automatically adds depth and lighting to existing codebases, with Playwright before/after previews.*

## 10. Risks & how to handle them

- **Scope creep** → milestones are gates. Ship M1–M2 publicly (even as a rough demo) before M4.
- **Browser support / WebGPU gaps** → verify current support at build time; CSS fallback from day one of M5.
- **Blend-mode compositing limits** (e.g. colour accuracy, stacking contexts, iframes, `position: fixed`) → document limitations; write ADRs for workarounds.
- **Layout-read cost** → dirty tracking + batching + culling; measure before optimising.
- **"Looks like a toy"** → the engine and its benchmarks are the star; effects showcase second.

## 11. How Claude Code should work on this

- Work **one milestone at a time**. At the start of each: write a short plan, list open questions, then build.
- Record significant decisions as ADRs in `docs/decisions/NNNN-title.md` (context, options, decision, consequences). These double as interview material.
- **Verify visually**: use Playwright screenshots of the dev/bench pages to check rendering, not just unit tests.
- Measure before optimising; put numbers in the PR/commit description.
- Keep shaders commented — explain the math (SDFs, penumbra estimation, cascades) so Lucas can explain every line in an interview.
- Don't add a dependency or tool just for resume keywords; every tool must solve a real problem.
- Small, reviewable commits. Explain non-obvious code to Lucas as you go — he must understand and own all of it.

## 12. Kickoff prompt (paste into Claude Code)

> Read `PROJECT_BRIEF.md` fully. Then: (1) create a concise `CLAUDE.md` with the working rules from section 11 and a pointer to the brief, (2) propose the M0 plan and any questions, (3) once I approve, set up M0 and then start M1. Explain the rendering approach to me before writing the first shader.
