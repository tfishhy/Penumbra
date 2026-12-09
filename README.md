# Penumbra

**Real lighting for the web. Your UI, with depth.**

A WebGPU engine that renders cast shadows, ambient occlusion, highlights and bounced light *over live HTML*. The page stays real HTML: text selection, clicks, accessibility and SEO are untouched.

![Cards and a badge casting soft, height-dependent shadows rendered by WebGPU over plain HTML](docs/images/m1-low-sun.png)

> 🚧 Early development: **M2 (live DOM sync + performance)** built: it tracks a live page by itself, lights at half resolution with pin-sharp edges, and does no work while idle. Real-hardware numbers are pending: try the [benchmark](https://tfishhy.github.io/penumbra/bench/) on your machine. See [`PROJECT_BRIEF.md`](PROJECT_BRIEF.md) for the vision and roadmap, and [`docs/decisions`](docs/decisions) for architecture decisions.

## Develop

Requires Node 22 and pnpm 10.

```sh
pnpm install
pnpm dev          # dev page at http://localhost:5173 (?debug tints the overlay; ?angle=&elevation=&softness=&strength= set the light)
pnpm test         # unit tests (Vitest)
pnpm test:e2e     # browser tests (Playwright, software WebGPU)
pnpm lint         # Biome
pnpm typecheck
pnpm --filter @penumbra/bench dev                # benchmark page (?n=100&quality=medium&auto)
pnpm --filter @penumbra/bench bench              # benchmark matrix on this machine's GPU (headed)
pnpm --filter @penumbra/bench bench --software   # same with SwiftShader, as CI runs it
```

Online (GitHub Pages, deployed from `main`): [dev page](https://tfishhy.github.io/penumbra/) · [benchmark](https://tfishhy.github.io/penumbra/bench/).

## Layout

```
packages/core   the engine (published later as `penumbra`)
apps/dev        sandbox page: plain HTML cards with the overlay on top
bench           benchmark page + Playwright harness (results as JSON)
docs/decisions  architecture decision records (ADRs)
docs/plans      one plan per milestone
```

## License

MIT
