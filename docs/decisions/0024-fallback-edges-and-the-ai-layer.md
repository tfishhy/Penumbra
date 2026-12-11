# 0024 · Fallback edges, text under glass, and the AI layer

## Context

Phase 11 had four items moved from earlier phases: the CSS fallback was flat on top (only shadows); text on tinted glass had never been measured; and the brief's M7 asks for an `llms.txt` and a Claude skill.

## Options

1. **Fallback edges:** (a) a gradient overlay element per lit element; (b) one more inset `box-shadow` per light in the shadow list the fallback already writes.
2. **Text under glass:** (a) a new contrast cap for tinted surfaces; (b) measure first, fix only what the engine breaks.
3. **`llms.txt`:** (a) written by hand; (b) generated from `docs/api.md`, with a sync test.
4. **Skill examples:** (a) React components; (b) plain HTML fragments with their own `createScene` call.

## Decision

1b, 2b, 3b, 4b.
- **An inset shadow (1b):** the fallback never adds elements, and the user's own `box-shadow` still wins (zero specificity). Offset along the shadow direction, an inset shadow lights the opposite edge: the one facing the light.
- **Measure (2b):** the per-element cap from Phase 9 already holds: no label went from AA to below. A second cap would only dim glass that is fine.
- **Generated (3b):** two hand-written references drift; one source and a test that fails on drift don't.
- **Fragments (4b):** an AI can copy them into any stack, and the dev page runs them unchanged (only the import line is swapped), so the examples are tested as they are taught.

## Consequences

- Core size unchanged by 11.2–11.4; the fallback chunk grows by the edge highlight (a few hundred bytes).
- `llms.txt` ships in the npm package; `docs/api.md` edits need `pnpm --filter penumbra-light llms`.
- `packages/skill` is not a package: a folder to copy into `.claude/skills/`. Publishing it anywhere is the owner's call.
- Remaining M7 item: an MCP server that renders a page and returns before/after screenshots.
