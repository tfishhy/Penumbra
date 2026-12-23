# CLAUDE.md — Penumbra

Real-time WebGPU lighting (shadows, highlights, glow, bounce light) over live HTML.
`PROJECT_BRIEF.md` describes the vision, architecture and budgets; `docs/LIGHTING_ROADMAP.md` is the current plan.

## First rule: keep working until the time runs out

This is the owner's standing instruction for every scheduled session, and it wins over any "one phase per session" wording elsewhere.

- A finished item, a finished phase, a checkpoint or a green CI run is **not** a reason to stop. Take the next open item in `docs/LIGHTING_ROADMAP.md`; when none is left, plan the next phase and start it.
- An item that looks big is not a reason to stop either: split it in the roadmap and do the first part.
- While CI or a long test runs, work on the next item. Don't end the turn to wait, and don't write a closing summary while there is time left.
- Stop at the time limit under "Session handover", or when something blocks all the open items.

## Helper agents: allowed until 2026-12-24 16:45 UTC

The owner's rule, for 24 hours. Until then it wins over any "no subagents or helpers" wording elsewhere; after that it has no effect, and this section can be deleted.

- Use subagents to get more done: independent roadmap items, looking for faults, reviews.
- Give each its own files or its own worktree. Helpers don't commit or push: the session gathers their work into its one commit.

## Commits: one per session

The owner's rule, and it wins over any other wording about commits, here or in the roadmap.

- **One commit per session,** pushed at the end with everything in it. A second one only to repair a `main` that this session broke.
- **No empty commits,** no "Session start" or "Work in progress" commits, none per item or for the roadmap alone.
- Keep finished items in the working tree until then, and run the tests on them as usual.
- A plain message: a short title, then a line for each item with its numbers.

## Session handover

A new session starts every 3 hours and always takes over from the one before.

- **Start:** run `date -u` and note the time, then pull `main`. Push nothing to mark the start. Never quit because of recent commits, whatever their age.
- **Before the push:** `git fetch origin main`. If `main` moved, merge and carry on. Sessions end by 2h50, so two don't overlap.
- **At 2h30 after the start:** begin no new items. **By 2h50:** have finished work pushed, CI read and the Handoff note updated, then end the session.
- **Unfinished work:** push it only if it doesn't break `main`, and say in the Handoff note what is left.

## Working on the code

- **Decisions:** record significant ones as ADRs in `docs/decisions/NNNN-title.md` (Context, Options, Decision, Consequences).
- **Check visually:** take Playwright screenshots of the dev pages, not just unit tests.
- **Measure before optimising,** and put the numbers in the commit message.
- **Comment the shaders:** explain the math (SDFs, penumbra estimation, cascades).
- **Dependencies** must solve a real problem.

## Hard constraints

- The engine never affects layout, hit-testing, focus order or accessibility (overlay canvas, `pointer-events: none`).
- Never require cross-origin isolation (SharedArrayBuffer is an optional fast path only).
- Budgets: ≤ 4 ms GPU at "medium" on integrated graphics; ≤ 1 ms main-thread JS when idle; core ≤ 31 KB gzip (`packages/core/scripts/size.ts`).
