# Penumbra skills

`penumbra-depth/` is an agent skill that teaches an AI assistant to light a UI with Penumbra by each element's role: heights, materials, hover and press, and when to add a light. It has three worked examples (`examples/`).

To use it with Claude Code, copy the folder into your project's `.claude/skills/` (or `~/.claude/skills/` for every project). The dev app renders each example at `/skill.html?example=dashboard|modal|landing`, and `skill.spec.ts` checks they light up.
