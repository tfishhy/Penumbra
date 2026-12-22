# CLAUDE.md — Penumbra

Real-time WebGPU lighting (shadows, highlights, glow, bounce light) over live HTML.
`PROJECT_BRIEF.md` describes the vision, architecture and budgets; `docs/LIGHTING_ROADMAP.md` is the current plan.

## First rule: keep working until the time runs out

This is the owner's standing instruction for every scheduled session, and it wins over any "one phase per session" wording elsewhere.

- A finished item, a finished phase, a checkpoint or a green CI run is **not** a reason to stop. Take the next open item in `docs/LIGHTING_ROADMAP.md`; when none is left, plan the next phase and start it.
- An item that looks big is not a reason to stop either: split it in the roadmap and do the first part.
- While CI or a long test runs, work on the next item. Don't end the turn to wait, and don't write a closing summary while there is time left.
- Stop at the time limit under "Session handover", when a newer session takes over, or when something blocks all the open items.

## Session handover

A new session starts every 3 hours and always takes over from the one before.

- **Start:** run `date -u` and note the time. Pull `main`, then push an empty commit "Session start: <UTC date and time>" and remember its hash. Never quit because of recent commits or a "Work in progress" commit, whatever their age.
- **Before each item and each push:** run `date -u` and `git fetch origin main`. If `main` has a newer "Session start" commit than yours, a new session has taken over: stop at once and push nothing more to `main`. If `main` moved without one, merge and carry on.
- **At 2h30 after the start:** begin no new items. **By 2h50:** have finished work pushed, CI read and the Handoff note updated, then end the session.
- **Unfinished work:** push it only if it doesn't break `main`, and say in the Handoff note what is left.

## Working on the code

- **Decisions:** record significant ones as ADRs in `docs/decisions/NNNN-title.md` (Context, Options, Decision, Consequences).
- **Check visually:** take Playwright screenshots of the dev pages, not just unit tests.
- **Measure before optimising,** and put the numbers in the commit message.
- **Comment the shaders:** explain the math (SDFs, penumbra estimation, cascades).
- **Dependencies** must solve a real problem.
- **Small, reviewable commits** with plain messages ("Add spotlight haze", "Fix shadow flicker on scroll").

## Hard constraints

- The engine never affects layout, hit-testing, focus order or accessibility (overlay canvas, `pointer-events: none`).
- Never require cross-origin isolation (SharedArrayBuffer is an optional fast path only).
- Budgets: ≤ 4 ms GPU at "medium" on integrated graphics; ≤ 1 ms main-thread JS when idle; core ≤ 31 KB gzip (`packages/core/scripts/size.ts`).
