# Install

Penumbra is one package, `penumbra-light`. It works with any page, framework or build tool.

```bash
npm i penumbra-light
```

## Light a page

Give the elements that stand off the page a height with `data-depth`, in CSS pixels. Then create a scene:

```html
<article class="card" data-depth="12">
  <h2>Monthly report</h2>
  <button data-depth="3">Download</button>
</article>

<script type="module">
  import { createScene } from "penumbra-light";
  createScene({ preset: "desk-lamp" });
</script>
```

The card now casts a soft shadow, and the button casts a smaller one onto the card. A nested element's height counts from its parent, so the button sits 3 px above the card, not the page.

## Pick a light

A preset sets up the lights in one word: `studio`, `desk-lamp`, `sunset`, `neon-night`, `overcast`, `gallery` or `aurora`. To place lights yourself, pass them to `setLights`:

```js
const scene = createScene();

scene.setLights([
  { type: "point", x: 600, y: 120, temperature: 2700 }, // a warm bulb above the page
  { type: "ambient", strength: 0.3 },                   // light from the rest of the room
]);
```

`x` and `y` are page coordinates in CSS pixels. [Lights](api.md#lights) lists every kind: sun, lamp, spotlight, softbox, neon tube, cursor and more.

## Say what things are made of

`data-material` changes how a surface catches the light:

```html
<div data-depth="20" data-material="glass">…</div>
<button data-depth="4" data-material="emissive">Go live</button>
```

Glass lets coloured light through its shadow. Emissive elements glow and light what's around them. [Materials](api.md#materials-data-material) shows all of them.

## Browsers without WebGPU

You don't need to do anything. Where WebGPU isn't available, Penumbra draws the same lights with CSS instead: shadows and highlights, without the GPU-only effects. `scene.mode` tells you which one is running.

## Next

- [Browser support](compatibility.md) explains what changes in the CSS fallback.
- [Releases](releases.md) covers versions and upgrades.

- [Tutorial](tutorial.md): light a full settings page, one step at a time.
- [Use with an AI agent](agents.md): let your coding agent add the depth.
- [Frameworks](frameworks.md): React, Vue, Svelte and `<penumbra-scene>`.
