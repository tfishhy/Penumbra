# Releases

Penumbra ships on npm as [penumbra-light](https://www.npmjs.com/package/penumbra-light). The core library, framework bindings, custom element and agent skill installer share one version.

## 0.2.0

- **New lights:** `beam` (cut to any shape), light through blinds, leaves or a pattern of your own, colours that flow along a light or a word, and a day that passes with `time`.
- **New surfaces:** elements cut into the page with a `data-depth` below 0, round edges with `data-bevel`, and grains such as leather and linen with `data-texture`.
- **More ways to use it:** heights and materials from your stylesheet (`penumbra-light/css`), shadows with the first paint (`penumbra-light/first`), and switches in the markup that work a lamp.
- **Faster:** about half the GPU time of 0.1.0 on a page of 100 cards, measured in software rendering.
- **Without WebGPU:** the CSS version looks much closer to the real one, by day and by night.
- **Fixed:** what is hidden under reduced motion no longer leaves its glow behind.

```bash
npm install penumbra-light@latest
```

## 0.1.0

This release includes live DOM lighting, automatic CSS fallback, adaptive quality and an optional rendering worker.

- Start with a [preset](recipes.md), or combine lights and materials using the [API](api.md).
- Use [React, Vue or Svelte](frameworks.md) or plain HTML.
- Install the [agent skill](agents.md) for help adding depth to an existing page.

To reproduce the examples with this version, pin it in your project.

```bash
npm install --save-exact penumbra-light@0.1.0
```

## Checking for updates

```bash
npm ls penumbra-light
npm view penumbra-light version
```

The first command reports your installed version. The second checks the latest npm release. Before upgrading, review the [full changelog](../packages/core/CHANGELOG.md) for API changes, update your lockfile and test your page in [both renderers](compatibility.md).

## Reporting an issue

[Open a GitHub issue](https://github.com/tfishhy/Penumbra/issues) with the package version, browser, device, value of `scene.mode` and a minimal example. For visual issues, include the same layout with lighting on and off.
