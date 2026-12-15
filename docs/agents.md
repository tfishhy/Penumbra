# Use with an AI agent

Penumbra ships a skill for coding agents. Install it once and your agent knows how to light a page: how high each kind of element sits, which material it gets, and when to add a light.

```bash
npx penumbra-light skill
```

Run it from your project root. It copies the `penumbra-depth` skill into `.agents/skills/` and `.claude/skills/`, and into the skills folder of any other agent the project already uses (`.cursor`, `.github`, `.gemini`, `.windsurf`, `.kiro`, `.opencode`). Add `--global` to install it for every project. Run it again to update it.

It works with Claude Code, Codex, Cursor, GitHub Copilot, Gemini CLI, Windsurf, OpenCode, Kiro and other agents that read `SKILL.md`. Your agent can run the command itself.

## Then ask

Restart your agent so it picks up the skill, then ask for what you want:

```
Add depth to the settings page. Keep it subtle.
Light the pricing page with a spotlight on the middle plan.
Make the dashboard feel like a desk at night.
```

The skill gives cards, menus, dialogs, toasts and buttons heights by their role, so a dialog always sits above the card it covers. It adds hover and press depth to buttons, and it picks lights from the [recipes](recipes.md).

## What agents can read

- [`llms.txt`](https://tfishhy.github.io/Penumbra/llms.txt) is the whole API as plain text. It also ships inside the npm package, at `node_modules/penumbra-light/llms.txt`.
- Every docs page has a markdown copy: add `.md` to its address, as in `docs/install.md`.
- The skill itself is in the repo at [`packages/skill/penumbra-depth`](https://github.com/tfishhy/Penumbra/tree/main/packages/skill/penumbra-depth), with three worked examples.
