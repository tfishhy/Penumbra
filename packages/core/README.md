# penumbra-light

**Real lighting for the web.** WebGPU cast shadows, ambient occlusion, highlights and bounce light, rendered over live HTML. The page stays real HTML: text selection, clicks, focus, accessibility and SEO are untouched.

```sh
npm i penumbra-light
```

```html
<div class="card" data-depth="12">A raised card</div>
<script type="module">
  import { createScene } from "penumbra-light";
  createScene({ theme: "auto" });
</script>
```

`data-depth` is a height in CSS px above the nearest lit ancestor. `data-material` is `matte` (default), `gloss`, `metal`, `glass`, `frosted` or `emissive`; emissive elements light their surroundings.

## React

```tsx
import { Depth, DepthProvider } from "penumbra-light/react";

<DepthProvider theme="auto">
  <Depth z={8} material="gloss" className="card">Raised</Depth>
</DepthProvider>
```

## Vue

```vue
<script setup>
import { Depth, DepthProvider } from "penumbra-light/vue";
</script>

<template>
  <DepthProvider theme="auto">
    <Depth :z="8" material="gloss" class="card">Raised</Depth>
  </DepthProvider>
</template>
```

## Custom element

```html
<script type="module">import "penumbra-light/element";</script>
<penumbra-scene theme="dark" night="0.3" transition="800">
  <div class="card" data-depth="8">Raised</div>
</penumbra-scene>
```

## Svelte

Two actions, no svelte dependency:

```svelte
<script>
  import { depth, scene } from "penumbra-light/svelte";
</script>

<main use:scene={{ theme: "auto" }}>
  <div class="card" use:depth={{ z: 8, material: "gloss" }}>Raised</div>
</main>
```

## What you get where

- **With WebGPU:** the full engine, on one transparent canvas with `pointer-events: none`. Zero work while nothing moves.
- **No WebGPU:** a generated `box-shadow` stylesheet with the same lights, so pages still have depth.
- **`createScene({ worker: true })`:** GPU work in a worker (OffscreenCanvas). Strict CSPs need `worker-src blob:`.

Core: ~15 KB gzip. The bounce-light and worker code load only when used.

Full API: [docs/api.md](https://github.com/tfishhy/Penumbra/blob/main/docs/api.md) · Demos and source: [github.com/tfishhy/Penumbra](https://github.com/tfishhy/Penumbra)

MIT licensed.
