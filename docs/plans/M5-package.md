# M5 — Package v0.1 (plan)

**Exit criterion (brief §7):** `npm i` into a fresh Vite/Next app works in < 5 lines.

As in M3 and M4, the work runs without stopping for approval; the open questions at the end record the defaults chosen.

## 1. API review and freeze

The current API matches the brief's draft (§4.5) except in one place. `createScene()` is `async` and resolves to `null` without WebGPU. The brief has a plain call that returns a handle, and that shape is better:

- **Setup stays in one place.** Apps (and the React bindings) create the scene in one synchronous call and configure it at once. Calls made before the GPU is ready are kept and applied when it is.
- **There is always a scene.** Without WebGPU it runs the CSS fallback instead of returning `null`, so apps need no branch.

```ts
const scene = createScene({ lights, quality: "auto" }); // sync
scene.mode;  // "starting" | "webgpu" | "css"
await scene.ready; // resolves to the mode once decided
scene.destroy();
```

New option: `renderer: "auto" | "webgpu" | "css"` (default `"auto"`: WebGPU if available, else CSS). Forcing `"css"` is also how the fallback is tested.

`scene.overlay` (the WebGPU canvas and device) becomes `scene.gpu: { device, format, canvas } | null`, for diagnostics.

The rest is reviewed for names and defaults, and then frozen. The decisions go in **ADR 0006**.

## 2. CSS fallback

Without WebGPU the engine writes one stylesheet, and no JavaScript runs per frame:

- **Shadows.** `:where([data-depth]) { box-shadow: var(--penumbra-shadow) }`. Zero specificity, so the page's own `box-shadow` always wins. Then one rule per (depth, material) pair present on the page sets `--penumbra-shadow`. Each shadow is offset and blurred by the sun's geometry, using the element's depth relative to its lit parent, plus a contact shadow from the sky light. Glass and frosted get fainter shadows (their transmission).
- **Glow.** Emissive elements get a coloured glow shadow from their `data-emission` or background colour.
- **Updates.** A MutationObserver adds rules when new depth/material pairs appear, and the stylesheet is rebuilt when lights, theme or preferences change.

It looks like a good design-system elevation scale. It knows nothing about lamps, heights between surfaces or bounce light.

## 3. Library build and size budget

- **Name.** The npm name `penumbra` is taken, so the package is **`penumbra-light`**, with React at **`penumbra-light/react`**: one package, React an optional peer dependency.
- **Build.** Vite library mode: ESM, `.d.ts` types, and the bounce chunk split out as now.
- **Size budget.** A CI script fails if the core entry exceeds **30 KB gzip**, excluding lazy chunks.

## 4. React bindings

- **API.** `<DepthProvider lights quality theme bounce>` owns one scene. `<Depth z material emission as>` renders an element with the data attributes. `useScene()` returns the scene.
- **Next.js.** Safe under server rendering: the scene is created in an effect.
- **Tests.** Unit tests for the components (server rendering to a string), and an e2e test on a React page.

## 5. Worker / OffscreenCanvas path (opt-in)

`worker: true` moves all GPU work to a dedicated worker. The canvas is transferred with `transferControlToOffscreen()`. The main thread keeps the DOM reads (they need the DOM) and posts slabs, lights and the view each frame.

- **Trade-off.** Today's engine main-thread cost is ~0.3 ms per frame, so the gain is small. The risk is a frame of lag while scrolling: the worker draws after the page has already scrolled.
- **Measure first.** Both get measured before deciding the default (ADR 0007).

## 6. Release

- **Changesets.** Changesets and a release workflow that publishes with an `NPM_TOKEN` secret. The owner adds the secret; nothing publishes without it.
- **Exit test.** A **consumer smoke test** in CI: a fresh Vite app installs the packed tarball and lights a card in 4 lines, and Playwright checks the shadow. This is the exit criterion, automated.
- **Docs.** `docs/api.md` (the frozen API), and the README's install section.

## Open questions (defaults chosen)

- **Package name.** `penumbra-light` is free on npm today; `@penumbra/*` would need an npm org the owner may not be able to get. It can be renamed before the first publish.
- **Worker default.** It stays opt-in unless the measurements show no scroll lag.
- **Browsers.** The CSS fallback covers browsers without WebGPU (Firefox stable on some platforms, older Safari). Visual regression across WebKit and Firefox (brief §5) runs against the fallback there.

## Outcome

- **Worker:** measured, and kept opt-in (ADR 0007). The engine CPU p50 went from 0.2 to 0.0–0.1 ms per changed frame (SwiftShader, n = 100 and 500), a small saving against a frame of scroll lag.
- **Exit criterion:** `pnpm --filter @penumbra/dev smoke` runs in CI. It packs the tarball, `npm install`s it into a fresh Vite app outside the workspace, type-checks against the published `.d.ts`, builds, and checks the card's shadow in Chromium (mode `webgpu`, luminance 172 under the card vs 240 on the open page). User code: one `data-depth` attribute and two lines of script. A Next.js app is not covered yet; the React bindings' server rendering is unit-tested instead.
- **Publishing** waits for the owner: add an `NPM_TOKEN` repository secret, then merge the "Version packages" pull request the release workflow opens.
