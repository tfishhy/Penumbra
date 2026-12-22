# CLAUDE.md — Penumbra

Real-time WebGPU lighting (shadows, highlights, glow, bounce light) over live HTML.
`PROJECT_BRIEF.md` describes the vision, architecture and budgets; `docs/LIGHTING_ROADMAP.md` is the current plan.

## Working on the code

- **Decisions:** record significant ones as ADRs in `docs/decisions/NNNN-title.md` (Context, Options, Decision, Consequences).
- **Check visually:** take Playwright screenshots of the dev pages, not just unit tests.
- **Measure before optimising,** and put the numbers in the commit message.
- **Comment the shaders:** explain the math (SDFs, penumbra estimation, cascades).
- **Dependencies** must solve a real problem.
- **Small, reviewable commits** with plain messages ("Add spotlight haze", "Fix shadow flicker on scroll").
- **Keep going after a phase:** when a roadmap phase is done and there is time, start the next one, until the next scheduled run. Then stop a few minutes early, with everything pushed, CI read and the Handoff note up to date, and no fresh "Work in progress" commit (it makes the next run stop).

## Hard constraints

- The engine never affects layout, hit-testing, focus order or accessibility (overlay canvas, `pointer-events: none`).
- Never require cross-origin isolation (SharedArrayBuffer is an optional fast path only).
- Budgets: ≤ 4 ms GPU at "medium" on integrated graphics; ≤ 1 ms main-thread JS when idle; core ≤ 31 KB gzip (`packages/core/scripts/size.ts`).
