# 0006 — The v0.1 public API, and the CSS fallback

- **Status:** accepted
- **Date:** 2026-12-09
- **Milestone:** M5

## Context

M5 freezes the API for the first npm release (brief §7). After a freeze, changes break users, so this is the last cheap moment to fix its shape. Two things were wrong with the pre-release API:

1. **`await createScene()` resolved to `null` without WebGPU.** Every app needed a branch, nothing could be configured before the device existed, and a React component couldn't create a scene during render or in a synchronous effect.
2. **No fallback.** Browsers without WebGPU (Firefox on most platforms, older Safari) got nothing at all, though the brief asks for a CSS fallback "from day one of M5" (§10).

Separately, the exports included internals: the overlay's frame API and math helpers. Exporting them would have frozen them too.

## Decision 1: `createScene()` is synchronous

```ts
const scene = createScene({ lights, quality: "auto" });
scene.mode;          // "starting" → "webgpu" | "css" | "none"
await scene.ready;   // the mode, once decided
```

- **Calls before the renderer starts are kept.** The scene owns the configuration: lights, theme, quality, bounce, slabs. It resolves themes and preferences itself, and pushes final values to whichever renderer runs: at start, and on every change.
- **Destroying while starting is safe.** If `destroy()` comes first, a device that arrives later is released at once.
- **`scene.overlay` became `scene.gpu`** (`{ device, format, canvas }` or null), for diagnostics only.

Internally, the scene holds a `Renderer`: the WebGPU one ([`gpu-renderer.ts`](../../packages/core/src/gpu-renderer.ts), the old scene body) or the CSS one ([`css-renderer.ts`](../../packages/core/src/css-renderer.ts)).

## Decision 2: the fallback is a generated stylesheet

**Options:**
1. Inline `box-shadow` per element, recomputed by JS. This overwrites the page's own shadows, and it needs per-element writes.
2. Render the overlay with Canvas 2D: the same model, CPU-drawn. Too slow per frame, and it duplicates the engine.
3. **One stylesheet**, with a rule per depth/material pair on the page. Each rule sets a custom property, and one zero-specificity rule applies it.

**Chosen: 3.**

```css
@property --penumbra-shadow { syntax: "*"; inherits: false; }
:where([data-depth]) { box-shadow: var(--penumbra-shadow, 0 0 #0000); }
:where([data-depth="8"]) { --penumbra-shadow: 6.7px 6.7px 9.6px rgb(0 0 0 / 0.4), 0px 0px 16px rgb(0 0 0 / 0.25); }
:where([data-depth="8"][data-material="glass"]) { --penumbra-shadow: … /* fainter */; }
```

- **It is close to the engine for suns and sky light.** The engine's shadow under a sun is a Gaussian-blurred rounded rectangle, which is what `box-shadow` draws: offset by the gap × cot(elevation), with a blur radius of 2σ.
- **No JavaScript per frame.** A MutationObserver adds rules when new depth/material pairs appear. Lights, theme and preference changes rewrite the sheet.
- **Pages win.** `:where()` has zero specificity, so a page's own `box-shadow` overrides the fallback.
- **The output is safe.** Only plain-number depths and known material names reach a selector.
- **Emissive elements glow.** They get a coloured shadow in their `data-emission` or background colour, as long as bounce is on.

**What CSS can't do:**
- the gap is always the element's own `data-depth`, never the real surface below;
- no lamps or cursor light;
- no rim highlights or sheen;
- no bounce light onto other elements.

## Decision 3: `renderer: "auto" | "webgpu" | "css"`

- `"auto"` (the default): WebGPU, else the CSS fallback.
- `"css"`: always the fallback. Lets sites choose it (battery, consistency) and is how the e2e suite tests it.
- `"webgpu"`: never falls back; the mode becomes `"none"`. The benchmark uses it.

## Decision 4: a small export surface

Exported:
- `createScene` and its types: `Scene`, `SceneOptions`, `SceneMode`, `SceneStats`, `FrameStats`, `BounceOptions`, `DEFAULT_BOUNCE`;
- the light types and defaults, `MAX_LIGHTS`;
- `MATERIAL_NAMES`, `MATERIALS`;
- `Quality`, `Theme`, `ThemeOption`, `THEME_LIGHTS`;
- `GpuTimings` and `Slab`.

No longer exported: the overlay API (`createOverlay`, `FrameInfo`, …), `shadowStep`, `sdRoundedBox`, `Preferences` and `CONTRAST_GAIN`. They stay internal and can change in any release.

The full reference is [`docs/api.md`](../api.md).

## Consequences

- **The breaking change is small and contained.** Every caller changed from `await createScene(…)` / `if (scene)` to `createScene(…)` / `await scene.ready`; the dev pages, bench and tests moved in the same commit.
- **Statistics are renderer-specific.** `onFrameStats` and `stats().gpu` only mean something with WebGPU; the fallback reports zero frames.
- **Manual mode is WebGPU-only.** `slabs` / `setSlabs` can't work in CSS, which can only style elements.
- **Coverage.** e2e tests cover the fallback: forced, auto-selected when no adapter exists, and `"webgpu"` without one. Unit tests cover the shadow maths, rule order and selector safety.
