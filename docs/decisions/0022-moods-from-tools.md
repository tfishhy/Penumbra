# 0022 · Moods from tools: night, patterns, temperature, and shader code on demand

## Context

The owner wanted pages that can feel cozy and lamp-lit, but was clear that Penumbra is a set of tools developers compose into any mood, not a set of built-in moods. Sixteen real-light scenarios (docs/LIGHTING_SCENARIOS.md) were built from the existing tools on one page; they showed what was missing: legible text under glows, a night mode, glare, warm falloff, attached long shadows, cool shade, patterned light, kelvin, and light that shows on dark pages. Adding effects also pushed the core past its 30 KB budget, three times.

## Options

1. **Moods:** (a) presets such as "cozy"; (b) only general tools (night, glare, warmth, grounded, pattern, temperature), each usable with any light.
2. **Night:** (a) darken the page by a fixed amount; (b) light the page only by its lights: inverse-square pools, an exposure curve, a floor, and on dark pages light added on top.
3. **Patterns:** (a) image textures (gobos as uploaded images); (b) procedural shapes projected along the light's rays.
4. **Size:** (a) raise the budget; (b) measure minified output; (c) load optional effects' shader code on first use.

## Decision

1b, 2b, 3b, 4c.
- **Tools, not moods (1b):** a preset decides the look for the developer; tools let them make a lamp-lit room, a moonlit page or a screen's glow from the same parts. The scenarios page shows sixteen moods built this way.
- **Night as light (2b):** a lamp's pool is the cue that makes a room read as lamp-lit; a uniform darkening loses it. The exposure curve avoids flat-topped discs; the floor and the sky fill keep text readable (3:1 at fill 0.3). Dark pages have no daylight to dim, so lights add there.
- **Procedural patterns (3b):** no texture upload or loading, exact blur with distance, and four shapes cover the scenarios. Images can be a later shape.
- **Code on demand (4c):** each effect then costs only the pages that use it, the budget keeps meaning what it says, and the loader is one table (`extras` in shadow-pass.ts).

## Consequences

- New options: `night`, `grounded`, and on lights `glare`, `warmth`, `pattern`, `temperature` (plus `data-glare`, `data-warmth`); shadows follow a coloured sky. All WebGPU only; the CSS fallback ignores them.
- A page turning on a lazy effect shows it a frame or two later, once the chunk has loaded.
- Core is 29.93 KB gzip; lazy shader chunks: patterns 0.83 KB, grounded 0.37, caustics 0.48, bloom about 0.4.
- The budget is still tight; the next phase should look at the size as a whole rather than one effect at a time.
