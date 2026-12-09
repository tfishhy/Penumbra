# M0 — Foundations (plan, approved 2026-12-09: Biome, name "Penumbra", Node 22 + pnpm 10, MIT)

**Exit criterion (brief §7):** `pnpm dev` shows a blank WebGPU canvas over an HTML page; CI green.

## Scope

1. **Monorepo skeleton.** pnpm workspaces + Turborepo. Root `package.json` with tasks `dev`, `build`, `test`, `lint`, `typecheck`, `format`.
   Only create the packages M0/M1 actually use:
   - `packages/core`: the engine. M0 contains only `createOverlay()` (feature-detect WebGPU, create a full-viewport canvas with `position: fixed; inset: 0; pointer-events: none`, configure the context, clear to transparent, handle resize and DPR).
   - `apps/dev`: a Vite page with a few plain HTML cards and the overlay on top. This is the sandbox for M1. It becomes `bench/`, `playground` and so on later.
   `fallback`, `react`, `mcp`, `site` and `skill` are **not** created yet (no empty packages).
2. **TypeScript strict.** Shared `tsconfig.base.json` with `strict`, `noUncheckedIndexedAccess`, `exactOptionalPropertyTypes` and `verbatimModuleSyntax`. `@webgpu/types` for the GPU typings.
3. **WGSL loading.** Shaders live in `.wgsl` files, imported as strings with Vite's `?raw`, so they get syntax highlighting and comments. No shader-bundling plugin until one is needed.
4. **Lint/format.** Proposal: **Biome** (one fast tool doing lint and format) rather than ESLint + Prettier. See question 2.
5. **Tests.**
   - Vitest in `packages/core`, with one real test (pure math: the rounded-box SDF in TS, which M1 reuses as the CPU reference for the shader).
   - Playwright smoke test: start the dev page, assert the canvas exists, that it is `pointer-events: none`, that a click on a card underneath still lands, and that a WebGPU adapter was obtained. Take a screenshot.
   - **Finding:** headless Chromium in this container gets a software WebGPU adapter (SwiftShader) with `--enable-unsafe-webgpu --enable-features=Vulkan --use-angle=swiftshader --use-webgpu-adapter=swiftshader`. So pixel-level visual tests of the real pipeline can run in CI without a GPU. It is slow, but correct. WebKit/Firefox jobs come later (brief: visual regression in 3 engines). Their WebGPU support in headless CI varies, so they may cover only the fallback path.
6. **CI.** GitHub Actions: install (pnpm cache), then lint, typecheck, unit tests, build, and the Playwright Chromium smoke test.
7. **ADR 0001.** Monorepo tooling choices (pnpm + Turborepo + Biome + Vite + Vitest + Playwright) and why.

## Open questions

1. **GitHub remote.** The repo exists locally only. The GitHub token in this session is invalid, so I can't create `tfishhy/penumbra`. Can you create an empty repo, or fix the GitHub connection, so I can push?
2. **Biome vs ESLint + Prettier.** Biome is simpler and faster. ESLint is more familiar to recruiters and has more rules. My recommendation is Biome.
3. **Name.** Keep "Penumbra" as the working package name (`penumbra` / `@penumbra/core`) for now? I haven't checked npm availability. That check belongs before M5 publishing, not now.
4. **Node/pnpm versions.** The container has Node 22 and pnpm 10. Pin these via `packageManager` and `.nvmrc`?
5. **Licence.** MIT?
