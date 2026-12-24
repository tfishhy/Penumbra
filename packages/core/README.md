# penumbra-light

Lighting for web pages. Penumbra draws shadows, highlights and glow over your HTML, cast by lights you place: a desk lamp, the evening sun, a spotlight.

**[See it live](https://tfishhy.github.io/Penumbra/)** · [Gallery](https://tfishhy.github.io/Penumbra/gallery.html) · [Docs](https://tfishhy.github.io/Penumbra/docs/install.html)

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

It runs on WebGPU and falls back to CSS in browsers that don't have it. Full docs live in [docs/api.md](https://github.com/tfishhy/Penumbra/blob/main/docs/api.md).

Building with an AI agent? Run this once and your agent knows how to use Penumbra:

```bash
npx penumbra-light skill
```

It installs a skill that Claude Code, Codex, Cursor, Copilot, Gemini CLI and other agents that read `SKILL.md` pick up. Your agent can run it too.

![One page in two halves: flat on the left; on the right the same cards and bars cast shadows, a ball is round, and three sheets of coloured glass throw their colours on the card below](https://raw.githubusercontent.com/tfishhy/Penumbra/main/docs/images/readme-before-after.webp)

Same HTML, same CSS. The left half is the plain page, and the right half has a sun over it. Every shadow falls away from that one light and gets longer the higher an element sits. Coloured glass lets its colour through.

## One page, four lights

![The same page four times: without light, in daylight, by moonlight, and under one lamp in the top right corner](https://raw.githubusercontent.com/tfishhy/Penumbra/main/docs/images/readme-lights.webp)

No light, daylight, moonlight, and one lamp in the corner. Between daylight and moonlight only the lights and the page's colours change, and you can ease from one to the other.

## On other pages

[![Four company sites: a list of customers where one stands out, a dark roadmap under a lamp, papers in the sun, and a chart like a skyline](https://raw.githubusercontent.com/tfishhy/Penumbra/main/docs/images/readme-sites.webp)](https://tfishhy.github.io/Penumbra/gallery.html)

These are live in the [gallery](https://tfishhy.github.io/Penumbra/gallery.html), with two more and their code to copy. The customer who needs an answer stands highest. The lamp shows what is due this week. The slider under the chart moves the sun.

## Light that changes with the page

A page can follow the time of day, and a checkbox can switch a lamp:

```html
<penumbra-scene theme="page" time="6:30 21:30" night="0.6">…</penumbra-scene>

<input type="checkbox" id="lamp" checked>
<penumbra-light temperature="2600" start-up="bulb" switch="#lamp"></penumbra-light>
```

Neither needs a script. A `data-depth` below 0 cuts an element in, `data-bevel` rounds its edge and `data-texture` gives it a grain. Shadows also follow whatever you animate, and elements that fade in bring their shadow along. There are pages for all of this in the [recipes](https://github.com/tfishhy/Penumbra/blob/main/docs/recipes.md).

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

The lighting starts a moment after the page is there. To have the shadows with the first paint, put half a kilobyte of CSS in the page's head: `npx penumbra-light first` prints it, or [`firstLight()`](https://github.com/tfishhy/Penumbra/blob/main/docs/api.md#shadows-with-the-first-paint-penumbra-lightfirst) makes it on your server. It steps aside when the lighting is ready.

For the lights, you can also start from a preset: `studio`, `desk-lamp`, `sunset`, `neon-night`, `overcast`, `gallery` or `aurora`.

React, Vue and Svelte each have bindings ([frameworks](https://github.com/tfishhy/Penumbra/blob/main/docs/frameworks.md)). In plain HTML, wrap the page in `<penumbra-scene>`.

New to this? [How to add lighting to a website](https://github.com/tfishhy/Penumbra/blob/main/docs/website-lighting.md) compares the ways to do it. To go further, start with the [tutorial](https://github.com/tfishhy/Penumbra/blob/main/docs/tutorial.md), then the [recipes](https://github.com/tfishhy/Penumbra/blob/main/docs/recipes.md) for moods like the ones above. [Controls to copy](https://github.com/tfishhy/Penumbra/blob/main/docs/controls.md) are the parts of a form cut into the page. [Lamps to copy](https://github.com/tfishhy/Penumbra/blob/main/docs/lamps.md) are small pieces of markup with a light in them, ready to paste. The [API reference](https://github.com/tfishhy/Penumbra/blob/main/docs/api.md) has a picture of every light, material and effect. [How it works](https://github.com/tfishhy/Penumbra/blob/main/docs/HOW_IT_WORKS.md) walks through the rendering. If something looks wrong or runs slow, see [troubleshooting](https://github.com/tfishhy/Penumbra/blob/main/docs/troubleshooting.md) and [performance](https://github.com/tfishhy/Penumbra/blob/main/docs/performance.md).

## Star it

If Penumbra is useful to you, a star on [GitHub](https://github.com/tfishhy/Penumbra) helps other people find it.

## License

[MIT](https://github.com/tfishhy/Penumbra/blob/main/LICENSE)
