# Penumbra

Real light for the web. Give an element a height and Penumbra lights your page with it: soft shadows that fall away from the lamp, glass that tints its shadow, buttons that glow on what's around them. Rendered on the GPU over the HTML you already have.

```bash
npm i penumbra-light
```

```html
<article data-depth="16" data-material="gloss">…</article>

<script type="module">
  import { createScene } from "penumbra-light";
  createScene({ preset: "desk-lamp" });
</script>
```

That's it. No canvas to manage, no changes to your layout. Full docs live in [docs/api.md](docs/api.md).

| Without Penumbra | With Penumbra |
|---|---|
| ![A smart-home dashboard on a flat dark page: a music card, an amber glass card, an energy card and a metal knob, with no light or shadow](docs/images/hero-off.webp) | ![The same dashboard at night under a warm lamp: shadows fall away from the light, the amber glass glows, the play button and album art light the card](docs/images/hero-evening.webp) |

Same HTML, same CSS; the right side adds one `createScene` call. The lamp's shadows lengthen with distance, the amber glass casts amber light, the album art lights its own card.

## The same page, other lights

| Afternoon sun through a window | Neon at night |
|---|---|
| ![The dashboard on a light page, a late sun casting window-pane light and long shadows across it](docs/images/hero-day.webp) | ![The dashboard lit by a pink and a cyan neon tube, each card's edge and shadow taking their colours](docs/images/hero-neon.webp) |

## Why

UI depth on the web is a `box-shadow` pasted on everything: the same grey blur under every card, pointing nowhere, lit by nothing.

- **Real lights.** Sun, lamps, spotlights, neon tubes, the cursor, light through blinds or leaves. Shadows point away from them, soften with height, and never stack to black.
- **Real materials.** `gloss`, `metal`, `chrome`, `glass`, `frosted`, `paper`, `velvet`, `emissive` and more. Glass tints the light through it; glowing elements light their neighbours.
- **Never in the way.** One overlay canvas with `pointer-events: none`. Layout, clicks, focus and screen readers stay exactly as they were.
- **Works everywhere.** WebGPU where it exists, a CSS fallback with the same lights everywhere else. About 30 KB gzipped, under 2 ms a frame on a laptop GPU, nothing drawn while the page is still.

## How it works

Mark what's raised with `data-depth` (a height in CSS pixels) and, optionally, what it's made of with `data-material`. Then light the scene:

```js
const scene = createScene({ theme: "dark", night: 0.8 });

scene.setLights([
  { type: "point", x: 740, y: 230, temperature: 2600 }, // a warm lamp
  { type: "ambient", strength: 0.3 },                   // the room's fill
]);
```

Or pick a mood in one word: `studio`, `desk-lamp`, `sunset`, `neon-night`, `overcast`, `gallery`.

Using React, Vue or Svelte? See [frameworks](docs/frameworks.md). There's also a `<penumbra-scene>` element for plain HTML.

## Learn more

- [Tutorial](docs/tutorial.md): light a page step by step
- [Recipes](docs/recipes.md): moods built from the pieces
- [API reference](docs/api.md): every light, material and effect, with pictures
- [How it works](docs/HOW_IT_WORKS.md): the rendering, explained
- [Troubleshooting](docs/troubleshooting.md) · [Performance](docs/performance.md)

## Development

Requires Node 22 and pnpm 10.

```bash
pnpm install
pnpm dev        # dev pages at localhost:5173 (the images above: /hero.html?mood=evening|day|neon|off)
pnpm test       # unit tests
pnpm test:e2e   # browser tests
```

## License

[MIT](LICENSE)
