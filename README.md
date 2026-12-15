<div align="center">

# Penumbra

**Real lighting for the web.**
Shadows, highlights and bounce light over your live HTML, rendered on the GPU.

[Live demo](https://tfishhy.github.io/Penumbra/) · [Showcase](https://tfishhy.github.io/Penumbra/showcase.html) · [Docs](docs/api.md) · [Tutorial](docs/tutorial.md)

![A dashboard lit by a desk lamp at night](docs/images/recipes/desk-at-night.png)

</div>

## What it is

Give an element a height with `data-depth`, and Penumbra lights the page: soft shadows that stretch away from the light, highlights on glossy and metal surfaces, colour bouncing between neighbours.

- **Your HTML stays your HTML.** The lighting is drawn on an overlay canvas, so layout, clicks, focus and accessibility are untouched.
- **Any light you want.** Sun, desk lamps, the cursor, neon tubes, a glowing screen, or a whole mood in one word with a preset.
- **Works everywhere.** WebGPU where it's available, a CSS fallback everywhere else.
- **Small and fast.** About 30 KB gzipped, built to stay within a few milliseconds on a laptop's integrated GPU.

| | |
|:-:|:-:|
| ![Neon on a wet street](docs/images/recipes/neon-street.png) | ![Morning sun through blinds](docs/images/recipes/morning-blinds.png) |
| ![A polished showroom](docs/images/recipes/showroom.png) | ![A room lit by a screen](docs/images/recipes/screen-lit-room.png) |

## Quick start

```sh
npm i penumbra-light
```

```html
<article class="card" data-depth="12" data-material="gloss">
  <h2>Raised card</h2>
  <button data-depth="3">Raised button</button>
</article>

<script type="module">
  import { createScene } from "penumbra-light";

  const scene = createScene({ preset: "sunset" });
  // or your own lights:
  // scene.setLights([{ type: "directional", angle: 135 }, { type: "cursor" }]);
</script>
```

`data-depth` is a height in CSS pixels. `data-material` picks the surface: `matte`, `gloss`, `metal`, `glass`, `frosted`, `emissive` and [more](docs/api.md#at-a-glance).

Using React, Vue or Svelte? See [frameworks](docs/frameworks.md).

## Learn more

- [Tutorial](docs/tutorial.md): light a page step by step
- [Recipes](docs/recipes.md): moods like the ones above
- [API reference](docs/api.md)
- [How it works](docs/HOW_IT_WORKS.md)
- [Troubleshooting](docs/troubleshooting.md) · [Performance](docs/performance.md)

## Development

Requires Node 22 and pnpm 10.

```sh
pnpm install
pnpm dev        # dev page at localhost:5173
pnpm test       # unit tests
pnpm test:e2e   # browser tests
```

## License

[MIT](LICENSE)
