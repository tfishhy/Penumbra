# Releases

Penumbra ships on npm as [penumbra-light](https://www.npmjs.com/package/penumbra-light). The core library, framework bindings, custom element and agent skill installer share one version.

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
