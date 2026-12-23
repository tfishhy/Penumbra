# Penumbra

Lighting for web pages. Penumbra draws shadows, highlights and glow over your HTML, cast by lights you place: a desk lamp, the sun through a window, a spotlight, the cursor.

From your project root:

```bash
npm i penumbra-light
```

Mark what's raised, then light the page:

```html
<article data-depth="16" data-material="gloss">…</article>

<script type="module">
  import { createScene } from "penumbra-light";
  createScene({ preset: "desk-lamp" });
</script>
```

It runs on WebGPU and falls back to CSS in browsers that don't have it. Full docs live in [docs/api.md](docs/api.md).

Building with an AI agent? Run this once and your agent knows how to use Penumbra:

```bash
npx penumbra-light skill
```

It installs a skill that Claude Code, Codex, Cursor, Copilot, Gemini CLI and other agents that read `SKILL.md` pick up. Your agent can run it too.

| Without Penumbra | With Penumbra |
|---|---|
| ![A smart-home dashboard on a flat dark page: a music card, an amber glass card, an energy card and a metal ball, with no light or shadow](docs/images/hero-off.webp) | ![The same dashboard at night under a warm lamp: shadows fall away from the light, the amber glass glows, the play button and album art light their card](docs/images/hero-evening.webp) |

Same HTML, same CSS. The only difference is one `createScene` call with a lamp hanging over the middle of the page. Shadows point away from it and get longer the farther a card sits. The amber glass lets amber light through, and the album art and play button light up the card they sit on.

## On other pages

| An essay in afternoon sun | A pricing page under a spotlight |
|---|---|
| ![A blog article with a photo and a pull quote, the late sun casting a window's shape and long soft shadows across the page](docs/images/readme-article.webp) | ![Three pricing plans on a dark page, a spotlight from above lighting the middle plan while the others fall into shadow](docs/images/readme-pricing.webp) |

On the left, the sun comes in low through a window and you can see the frame on the page. On the right, one spotlight picks out the plan you want people to choose, and the other two fall back into the dark.

## Light that changes with the page

| A day that passes as you scroll | A lamp, a sign and the room, each on a checkbox |
|---|---|
| ![One page at four points of its scroll: pink morning light with long shadows, forenoon, low orange evening sun, and night with one lamp lit](docs/images/readme-day.webp) | ![A bar's page with its switches: lamp and sign lit in the dark, the room's light on, the lamp alone, the sign alone](docs/images/readme-switches.webp) |

| Cards that turn catch the light by how they lean | A lamp in each component, lit while a table is free |
|---|---|
| ![Record sleeves under one lamp: those turned to it are bright, one turned away is dark, and each has the shadow of its tilt](docs/images/readme-records.webp) | ![Three restaurant tables as cards: two with a lit lamp over them, and one that is held and dark](docs/images/readme-tables.webp) |

| Fields, switches and trays cut into the surface | Leather, linen and paper, with no image on the page |
|---|---|
| ![A radio's front with its dial, keys, switches and grille sunk into it, each shaded by its own walls, and the dial lit at night](docs/images/readme-radio.webp) | ![A leather notebook on a linen cloth under a lamp, its title pressed into the cover, with paper cards and a brass pen beside it](docs/images/readme-notebook.webp) |

```html
<penumbra-scene theme="page" time="6:30 21:30" night="0.6">…</penumbra-scene>

<input type="checkbox" id="lamp" checked>
<penumbra-light temperature="2600" start-up="bulb" switch="#lamp"></penumbra-light>
```

The first two pages have no script of their own; in the others CSS turns the cards, and a button works the lamp beside it. A `data-depth` below 0 cuts an element in, `data-bevel` rounds its edge and `data-texture` gives it a grain. Shadows also follow whatever you animate, and elements that fade in bring their shadow along. They are in the [recipes](docs/recipes.md).

## Why

Most depth on the web is a `box-shadow`. The same grey blur sits under every card, offset down and to the right, whatever else is on the page. Nothing casts it, so nothing about it ever changes.

- **Lights you place.** A lamp at a point, the sun at a time of day, a spotlight, a beam cut to any shape, a neon tube, the cursor, light through blinds or leaves. Shadows fall away from the light, soften as an element rises, and don't pile up to black where they overlap.
- **Materials.** `data-material` says what a surface is made of: `gloss`, `metal`, `chrome`, `glass`, `frosted`, `paper`, `velvet`, `emissive` and a few more. Coloured glass tints the light that passes through it. Emissive elements light what's around them.
- **Nothing else changes.** The lighting is one canvas over the page with `pointer-events: none`. Layout, clicks, focus order and screen readers work exactly as before.
- **Small and cheap.** About 30 KB gzipped. 1.6 ms of GPU time a frame with 500 lit elements on a desktop, and no frames at all while the page is still.

## How it works

Give each raised element a `data-depth`, its height in CSS pixels. A nested element's height counts from its parent. Then add lights:

```js
const scene = createScene({ theme: "dark", night: 0.8 });

scene.setLights([
  { type: "point", x: 740, y: 230, temperature: 2600 }, // a warm bulb
  { type: "ambient", strength: 0.3 },                   // light from the rest of the room
]);
```

The heights can be in your stylesheet instead of the markup:

```css
.card       { --lit-depth: 16; --lit-material: gloss }
.card:hover { --lit-depth: 24 }
@media (prefers-color-scheme: dark) { :root { --lit-night: 0.8 } }
```

```js
import { lightFromCss } from "penumbra-light/css";

lightFromCss(scene);
```

The lighting starts a moment after the page is there. To have the shadows with the first paint, put half a kilobyte of CSS in the page's head: `npx penumbra-light first` prints it, or [`firstLight()`](docs/api.md#shadows-with-the-first-paint-penumbra-lightfirst) makes it on your server. It steps aside when the lighting is ready.

For the lights, you can also start from a preset: `studio`, `desk-lamp`, `sunset`, `neon-night`, `overcast`, `gallery` or `aurora`.

React, Vue and Svelte each have bindings ([frameworks](docs/frameworks.md)). In plain HTML, wrap the page in `<penumbra-scene>`.

To go further, start with the [tutorial](docs/tutorial.md), then the [recipes](docs/recipes.md) for moods like the ones above. [Controls to copy](docs/controls.md) are the parts of a form cut into the page. [Lamps to copy](docs/lamps.md) are small pieces of markup with a light in them, ready to paste. The [API reference](docs/api.md) has a picture of every light, material and effect. [How it works](docs/HOW_IT_WORKS.md) walks through the rendering. If something looks wrong or runs slow, see [troubleshooting](docs/troubleshooting.md) and [performance](docs/performance.md).

## Development

You need Node 22 and pnpm 10.

```bash
pnpm install
pnpm dev        # dev pages at localhost:5173
pnpm test       # unit tests
pnpm test:e2e   # browser tests
```

The README's images come from `hero.html`, `readme-article.html` and `readme-pricing.html` in `apps/dev`. Add `?mood=off` or `?off` to see a page unlit.

## License

[MIT](LICENSE)
