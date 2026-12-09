# Penumbra

**Real lighting for the web. Your UI, with depth.**

A WebGPU engine that renders cast shadows, ambient occlusion, highlights and bounced light *over live HTML*. The page stays real HTML: text selection, clicks, accessibility and SEO are untouched.

![Cards and a badge casting soft, height-dependent shadows rendered by WebGPU over plain HTML](docs/images/m1-low-sun.png)

> 🚧 Early development: **M1 (static shadows prototype)** done, M2 (live DOM sync + performance) next. See [`PROJECT_BRIEF.md`](PROJECT_BRIEF.md) for the vision and roadmap, and [`docs/decisions`](docs/decisions) for architecture decisions.

## Develop

Requires Node 22 and pnpm 10.

```sh
pnpm install
pnpm dev          # dev page at http://localhost:5173 (?debug tints the overlay; ?angle=&elevation=&softness=&strength= set the light)
pnpm test         # unit tests (Vitest)
pnpm test:e2e     # browser tests (Playwright, software WebGPU)
pnpm lint         # Biome
pnpm typecheck
```

## Layout

```
packages/core   the engine (published later as `penumbra`)
apps/dev        sandbox page: plain HTML cards with the overlay on top
docs/decisions  architecture decision records (ADRs)
```

## License

MIT
