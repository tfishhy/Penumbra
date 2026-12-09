# 0001 — Monorepo and tooling

- **Status:** accepted
- **Date:** 2026-12-09
- **Milestone:** M0

## Context

Penumbra will grow into several packages (core engine, CSS fallback, React bindings, MCP server) and apps (dev sandbox, site, playground, benchmarks). They share types and must be versioned and tested together. Every tool has to solve a real problem (PROJECT_BRIEF §11). None is added for résumé keywords.

## Options and decisions

| Concern | Chosen | Alternatives considered | Why |
|---|---|---|---|
| Package manager / workspaces | **pnpm 10** workspaces | npm, yarn workspaces | Strict `node_modules`: a package can't import a dependency it didn't declare, which catches the mistakes that break published libraries. Fast, disk-efficient. |
| Task runner | **Turborepo** | Nx, plain `pnpm -r` | Runs tasks in dependency order and caches results, so CI skips unchanged packages as the repo grows. Smaller conceptual surface than Nx. |
| Language | **TypeScript 7, strict**, plus `noUncheckedIndexedAccess` and `exactOptionalPropertyTypes` | TS 5.x | TS 7 (native compiler) is current stable and much faster. The extra strictness matters here: indexing GPU-buffer arrays is where silent `undefined` bugs would come from. |
| Lint + format | **Biome** | ESLint + Prettier | One fast binary, one config, lint and format in one pass. Its recommended rules cover what we need. Markdown is excluded so docs (and the brief) are never rewritten. |
| Dev server / app build | **Vite** | webpack, Parcel | Fast HMR. `?raw` imports let WGSL shaders live in real `.wgsl` files. |
| Unit tests | **Vitest** | Jest | Shares Vite's TS/ESM handling, so there is no separate transform config. |
| Browser tests | **Playwright** (Chromium for now) | Puppeteer, Cypress | Drives Chromium, WebKit and Firefox from one API. That is needed for the brief's three-engine visual regression later. |

## Not added yet (deliberately)

- **Library bundler (tsup/tsdown/Vite library mode):** `packages/core` exports its TypeScript source directly (`"exports": "./src/index.ts"`), and the dev app compiles it through Vite. Nothing is published until M5, so a build step would be dead weight. To be decided in M5 together with bundle-size budgets.
- **Changesets:** only needed once something is published (M5).
- **Empty `fallback` / `react` / `mcp` / `site` packages:** created in the milestone that fills them.

## Key finding: WebGPU in headless CI

GitHub Actions runners have no GPU. Chromium ships **SwiftShader**, a CPU implementation of Vulkan, and can run WebGPU on it:

```
--enable-unsafe-webgpu --enable-features=Vulkan
--use-angle=vulkan --use-vulkan=swiftshader --use-webgpu-adapter=swiftshader
```

`--use-angle=vulkan` matters. With `--use-angle=swiftshader` (SwiftShader's GL path) the WebGPU device is created, but canvas frames never reach the composited page, and in some runs the device is lost. The compositor and WebGPU must share the Vulkan backend. Found by testing four flag sets against a canvas cleared to red.

Two things are required, and both were found by experiment, testing flag sets and environments against a canvas cleared to red, on this dev container and on GitHub's runners:

1. **Flags:** `--use-angle=vulkan` matters. With `--use-angle=swiftshader` (SwiftShader's GL path), the WebGPU device is created but canvas frames never reach the composited page. The compositor and WebGPU must share the Vulkan backend.
2. **A system Vulkan setup must be installed: `libvulkan1` + `mesa-vulkan-drivers`.** Without it (stock `ubuntu-latest`, and even the official Playwright Docker image), *every* flag set fails: the device is created, then immediately lost ("Device was destroyed" / "A valid external Instance reference no longer exists"). The loader alone is **not** enough (tested: same failure). With both installed, rendering works in headless and headed (xvfb) mode, and a single draw is presented (no warm-up frame needed). Chromium still renders on its bundled SwiftShader, not Mesa; why Mesa's packages are needed is not established. A plausible guess is a shared-library dependency they pull in. Mesa's own software Vulkan (lavapipe, `--use-vulkan=native`) did *not* present frames. SwiftShader is the path that works.

Consequence: visual regression tests can check **real rendered pixels from the real pipeline** in CI. M0's smoke test already asserts a premultiplied-alpha blend result to ±3/255. SwiftShader is slow, so performance numbers must come from real hardware (M2 bench), never from CI.

## Consequences

- One `pnpm install` and `pnpm dev` for everything. CI runs `lint → typecheck → test → build → e2e`.
- WebKit/Firefox jobs are added when there is rendering to compare (M1+). Their headless WebGPU support may limit them to the fallback path.
