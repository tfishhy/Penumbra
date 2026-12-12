# Penumbra

**Real lighting for the web. Your UI, with depth.**

A WebGPU engine that renders cast shadows, ambient occlusion, highlights and bounced light *over live HTML*. The page stays real HTML: text selection, clicks, accessibility and SEO are untouched.

**New here? Start with the tutorial:** [Light your first page](docs/tutorial.md), a settings screen lit in seven steps.

![Material showcase: tiles lit by Penumbra on the left, the same markup with a layered CSS box-shadow on the right](docs/images/showcase-sun-light.png)

> 🚧 Early development: **M5 (package v0.1)** built: the npm package `penumbra-light` (first release pending), with React bindings, a CSS fallback and opt-in worker rendering. Suns, lamps, a cursor light and sky light (contact shadows), edge highlights and sheen, and materials (matte, gloss, metal, glass, frosted, emissive). Glowing elements tint their surroundings through 2D radiance cascades, with glow shadows behind tall elements. There are light and dark themes, and the engine respects reduced-motion and contrast preferences. Lights combine by sharing the page's light, so overlapping shadows never pile up to black. Shadows take a cool sky colour, dark pages show height as lift, coloured lamps tint what they reach, and haze draws soft light shafts. Elements can be rotated, have uneven corners, or cast the shadow of an icon's shape (`data-depth-shape="alpha"`). Quality `"auto"` picks the lighting resolution from measured GPU time. Beyond suns and lamps there are overhead and window lights, softboxes with contact-hardening shadows, spotlights, neon tubes, elements that glow as real lights (`data-light`), a sky brighter from above, a time-of-day sun (`sunAt("18:30")`), candle flicker and pulsing neon, and coloured lights that mix like light (red, green and blue lamps cast cyan, magenta and yellow shadows). Materials range from paper (edges that glow softly), satin plastic, chrome and acrylic (cut edges glowing in its colour) to velvet, holographic film and translucent wax, with per-element `data-roughness`, `data-metalness` and `data-transmission` knobs. Effects: caustics under glass, gloss that mirrors nearby glows, bloom around blinding highlights, embossed or engraved text that follows the light (`data-depth-text`), elements that rise on hover and sink when pressed (`data-depth-hover`, `data-depth-press`), and a sun with perspective (`parallax`). It copes with real pages: content clipped by `overflow` or scrolled out of a scroll box casts nothing, scroll boxes keep their shadows, and quality `"auto"` drops bounce light, then haze, then draws less often rather than slow a weak device below 60 fps; a Next.js app (`apps/next`) checks the React bindings with server rendering. Glowing elements light the edges turned toward them. Worker mode, the CSS fallback (whose shadows follow lamps, bars and the cursor) and the main-thread renderer behave alike; labels on glowing surfaces keep WCAG AA contrast, and a change to one element rescans only its subtree. For any mood, from a lamp-lit room to a moonlit page: `night` lights the page only by its lights (pools that fall off like real lamps, and light that shows on dark pages), spotlights can follow the pointer (`target: "cursor"`), hazy beams carry drifting `dust`, dark rooms turn faintly blue and lamp pools light the room around them, lights take `glare`, `warmth` (redder as they fade), a `temperature` in kelvin and a `pattern` to shine through (window panes, blinds, leaves, water), `grounded` keeps long shadows attached, shadows take a coloured sky's hue, and glows hold back over text so labels stay readable. Elements can hide a light under them (`data-backlight`), a video or canvas can light the room in what it shows, display headings cast the shadows of their letters (`data-depth-shape="text"`), and lights and night can ease from one setting to the next (`setLights(lights, { duration })`). The scenarios page (`apps/dev/scenarios.html`) lights one ordinary page seventeen ways with these tools. Six lighting presets (`createScene({ preset: "sunset" })`: studio, desk-lamp, sunset, neon-night, overcast and gallery) set up a whole rig in one word, and [`docs/api.md`](docs/api.md#at-a-glance) shows every light, material and effect with a picture. See the [material showcase](https://tfishhy.github.io/Penumbra/showcase.html) next to plain CSS shadows, and run the [benchmark](https://tfishhy.github.io/Penumbra/bench/) on your machine (real-hardware numbers are pending). [`PROJECT_BRIEF.md`](PROJECT_BRIEF.md) has the vision and roadmap; [`docs/decisions`](docs/decisions) has the architecture decisions, and [`docs/HOW_IT_WORKS.md`](docs/HOW_IT_WORKS.md) explains the techniques.

## Use (the v0.1 API: [`docs/api.md`](docs/api.md))

```sh
npm i penumbra-light
```

```html
<article class="card" data-depth="12" data-material="gloss">
  <h2>Raised card</h2>
  <button data-depth="3">Raised button</button> <!-- 3 px above the card -->
</article>
<script type="module">
  import { createScene } from "penumbra-light";
  const scene = createScene({ theme: "auto" }); // CSS fallback without WebGPU
  // Or a whole rig in one word: createScene({ preset: "sunset" })
  // Optional: your own lights (sun, lamps, cursor, sky, spot, area, tube, overhead, edge)
  scene.setLights([{ type: "directional", angle: 135 }, { type: "cursor" }, { type: "ambient" }]);
</script>
```

`data-depth` is a height in CSS px, relative to the nearest lit ancestor. `data-material` is one of `matte` (default), `gloss`, `metal`, `brushed`, `paper`, `plastic`, `chrome`, `acrylic`, `velvet`, `iridescent`, `translucent`, `glass`, `frosted` or `emissive`.

For AI tools, [`packages/core/llms.txt`](packages/core/llms.txt) (shipped in the npm package) is the same reference as plain text, [`packages/skill`](packages/skill) has a Claude skill that adds depth to a UI by each element's role, and [`packages/mcp`](packages/mcp) is an MCP server whose tools return before and after screenshots of a page (`preview_depth`), add depth to HTML by role (`annotate_depth`), lint depth markup (`lint_depth`) and compose scene options for a mood (`scene_options`).

To compose a mood from these tools (a desk at night, a screen-lit room, morning blinds, a showroom, a wet neon street), see the [recipes](docs/recipes.md). For how light reads on dark themes (lift, shadow floors, day and night light, contrast), see [Light on dark themes](docs/dark-themes.md); for phones (two viewports, touch, quality), [Penumbra on phones](docs/phones.md).

Something not working, or too slow? See [troubleshooting](docs/troubleshooting.md) and [performance](docs/performance.md).

React: `<DepthProvider>` creates the scene, and `<Depth z={12}>` raises an element (see [`docs/api.md`](docs/api.md#react-penumbra-lightreact)). Svelte: `use:scene` on a container and `use:depth={{ z: 12 }}` on an element (see [`docs/api.md`](docs/api.md#svelte-penumbra-lightsvelte)). Angular, Solid, Lit and anything else: the `<penumbra-scene>` custom element, with a recipe for each in [`docs/frameworks.md`](docs/frameworks.md).

### An example app to copy

[`apps/next/app/moods`](apps/next/app/moods/moods.jsx) is one page lit three ways (morning sun, a desk lamp at night, a neon street), switched at runtime: each mood is a set of `<DepthProvider>` props (`lights`, `night`, `theme`, `floor`), and `transition={1200}` eases the lights and the night from one to the next. It is a Next.js app, so it also shows the scene starting after hydration on a server-rendered page. Run it with `pnpm --filter @penumbra/next dev` and open `http://localhost:3100/moods`; `pnpm --filter @penumbra/next check` builds it and checks it in a browser.

### Without a build step

[`examples/plain/index.html`](examples/plain/index.html) is the same idea as one HTML file: `<penumbra-scene preset="studio" transition="1200">` around the page, `data-depth` and `data-material` on the elements, and an import map that says where `penumbra-light/element` lives (here the package built in this repository; in a project, `node_modules/penumbra-light/dist/element.js` or wherever that `dist` folder is served). Three buttons switch moods by setting the element's `preset` and `night` attributes, which ease over `transition`. Build the package (`pnpm --filter penumbra-light build`), serve the repository's root with any static server (`npx serve .`), and open `/examples/plain/`.

An emissive element glows in its background colour, or in `data-emission="#00b4ff"`, and tints the surfaces around it. `createScene({ bounce: { strength: 1, reach: 512 } })` tunes this, and `bounce: false` turns it off. The bounce code is a separate chunk, loaded only once an emissive element appears.

| Dark theme, cursor light | Lamp |
|---|---|
| ![Dark theme with a cursor light over a gloss tile](docs/images/showcase-cursor-dark.png) | ![A lamp casting shadows away from itself](docs/images/showcase-lamp-light.png) |
| **Bounce light** (dark) | **Bounce light** (light) |
| ![An orange emissive button lights the page and the card beside it; a tall wall below casts a glow shadow](docs/images/glow-dark.png) | ![The same in the light theme: the near card picks up an orange tint](docs/images/glow-light.png) |
| **Spotlight** (light; dark with haze) | **Red, green and blue lamps** (before the mixing fix, after, dark with haze) |
| ![A spotlight's pool with hard shadows inside](docs/images/roadmap/2.4-spot.png) | ![Cyan, magenta and yellow shadows from three coloured lamps](docs/images/roadmap/2.10-rgb.png) |
| **Chrome** (a lamp over metal, then chrome) | **Iridescent** (the lamp far, then over the tile) |
| ![Polished metal and chrome under a lamp: chrome shows a small sharp reflection](docs/images/roadmap/3.4-chrome.png) | ![A holographic tile whose highlight shifts hue around the lamp](docs/images/roadmap/3.7-iridescent.png) |
| **Caustics** (clear glass; red glass) | **Embossed and engraved text** (light; dark) |
| ![Bright caustic bands just inside the shadows of clear and red glass](docs/images/roadmap/4.1-caustics.png) | ![Embossed and engraved text lit from the top left](docs/images/roadmap/4.5-emboss.png) |

**Presets** (`presets.html?gallery=1`): the same page under studio, desk-lamp, sunset, neon-night, overcast and gallery.

**Scenarios** (`scenarios.html`): one page lit seventeen ways, from daylight to candlelight, built only from Penumbra's tools.

![Sixteen scenarios](docs/images/roadmap/9.10-scenarios.png)

![Six frames of one product page, each lit by a different preset](docs/images/presets-gallery.png)

## Develop

Requires Node 22 and pnpm 10.

```sh
pnpm install
pnpm dev          # dev page at http://localhost:5173 (?debug tints the overlay; ?angle=&elevation=&softness=&strength= set the light; ?theme=)
                  # showcase at http://localhost:5173/showcase.html (?light=sun|lamp|cursor&theme=light|dark)
                  # presets at http://localhost:5173/presets.html (?preset=sunset; ?gallery=1 shows all six)
pnpm test         # unit tests (Vitest)
pnpm test:e2e     # browser tests (Playwright, software WebGPU)
pnpm --filter @penumbra/dev screenshots          # regenerate docs/images from the showcase
pnpm lint         # Biome
pnpm typecheck
pnpm --filter @penumbra/dev smoke                # pack the package, install it into a fresh Vite app, check a shadow
pnpm changeset                                   # describe a change to the published package (see .changeset/README.md)
pnpm --filter @penumbra/bench dev                # benchmark page (?n=100&quality=medium&auto)
pnpm --filter @penumbra/bench bench              # benchmark matrix on this machine's GPU (headed)
pnpm --filter @penumbra/bench bench --software   # same with SwiftShader, as CI runs it
```

Online (GitHub Pages, deployed from `main`): [dev page](https://tfishhy.github.io/Penumbra/) · [material showcase](https://tfishhy.github.io/Penumbra/showcase.html) · [benchmark](https://tfishhy.github.io/Penumbra/bench/).

## Layout

```
packages/core   the engine, published as `penumbra-light`
apps/dev        dev page (plain HTML cards with the overlay on top) and material showcase
bench           benchmark page + Playwright harness (results as JSON)
docs/decisions  architecture decision records (ADRs)
docs/plans      one plan per milestone
```

## License

MIT
