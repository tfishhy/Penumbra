# CLAUDE.md — Penumbra

Real-time WebGPU lighting (shadows, AO, highlights, bounce light) over live HTML.
**`PROJECT_BRIEF.md` is the source of truth** for vision, architecture, milestones and budgets. Read it before starting work.

## Working rules

- **One milestone at a time** (M0 → M8, brief §7). Each milestone has an exit criterion; don't skip ahead.
  At the start of each: write a short plan + open questions, get approval, then build.
- **ADRs** for significant decisions: `docs/decisions/NNNN-title.md` (Context, Options, Decision, Consequences).
- **Verify visually**: Playwright screenshots of dev/bench pages, not just unit tests.
- **Measure before optimising.** Put numbers in commit/PR descriptions.
- **Comment shaders thoroughly** — explain the math (SDFs, penumbra estimation, cascades) so every line can be explained in an interview.
- **No resume-keyword dependencies.** Every tool/dependency must solve a real problem.
- **Small, reviewable commits.** Explain non-obvious code to Lucas as you go — he must understand and own all of it.

## Commits (owner's standing instruction)

- **Every commit is authored by the owner:** `git -c user.name="tfish" -c user.email="72318722+tfishhy@users.noreply.github.com" commit ...`. No `Co-Authored-By` or `Claude-Session` lines.
- **Simple, human commit messages**, the way a person would write them: "Add spotlight haze", "Fix shadow flicker on scroll". No milestone codes (M6, 14.3), no long lists. A session that pushes unfinished work starts the message with "Work in progress:" (see the session check below).

## Hard constraints (from the brief)

- The engine never affects layout, hit-testing, focus order or accessibility (overlay canvas, `pointer-events: none`).
- Never require cross-origin isolation (SharedArrayBuffer is an optional fast path only).
- Budgets: ≤ 4 ms GPU at "medium" on integrated graphics; ≤ 1 ms main-thread JS when idle; core ≤ ~30 KB gzip.

## Using the owner's usage well (owner's standing instruction)

- **No subagents/helpers** unless the owner asks: each one re-reads the repo cold (~120–210k tokens). One session works the items one after another (never several in parallel).
- **Check no other session is working, first thing.** Before any other step, run `git fetch origin main` and `git log -5 --format='%cr %s' origin/main`. If a commit from the last 2 hours starts with "Work in progress" (or says "WIP"), another session is mid-phase: stop at once and change nothing. Re-check before each push; if main moved under you, merge or stop, never redo its items.
- **One session per phase, and finish it.** A session keeps going item after item until its phase and checkpoint are done; never stop after one item or to wait for approval. Only then leave a handoff note in the roadmap for the next session. While a long e2e run or bench is going, keep working (docs, the next item's plan) instead of ending the turn.
- **Few screenshots, short logs.** Look at an image only when judging visuals; pipe test/build output through `tail`/`grep`; don't dump merge conflicts or whole files.
- **Effort medium** by default. E2E runs, builds and benches cost machine time, not usage: waiting on them is cheap.
- Simple, short status messages to the owner.
