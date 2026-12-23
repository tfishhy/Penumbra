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

For a page that should be remembered, ask for an idea, then push it:

```
Find a light for this bakery's landing page. Where would it come from?
Make it bolder. Now a little warmer.
Critique the lighting and fix the worst thing.
```

## How it designs

Asked for lighting with no other guidance, an agent reaches for the same things every time: violet glow, everything glass, every card raised to the same height. The skill works against that:

- **A source first.** Before any code it writes one sentence saying where the light comes from, in the subject's own world, and names the one element the page is about. Sixteen worked [directions](https://tfishhy.github.io/Penumbra/directions.html) show what that looks like.
- **Words with a meaning.** `bolder`, `quieter`, `softer` and the others each change the lights in a fixed way, so a request turns into the same move every time.
- **A checker that isn't a model.** It finds what nobody chose: one height for everything, glow everywhere, a second shadow from your CSS, shadows cut off by a carousel, a pattern blurred to a stain, text lost in the dark.
- **A critique** with a score out of 20 and findings ranked P0 to P3, worst first.
- **A memory.** Decisions go in `LIGHTING.md` in your project, so the next change belongs to the same room. A short block in it is read by the checker: `npx penumbra-light check src/` then also reports a card at a height you don't use, a second source of light, or a colour from nowhere. `npx penumbra-light directions <id>` prints that block for you.

The tools work without an agent too:

```bash
npx penumbra-light check src/                       # weak or lazy lighting in your markup
npx penumbra-light check styles/                    # the same for --lit- properties in .css and .scss
npx penumbra-light check http://localhost:3000      # text your lighting makes hard to read, and doubled shadows
npx penumbra-light directions                       # the sixteen directions
npx penumbra-light directions blinds > scene.json   # one, as scene options and markup
npx penumbra-light move bolder warmer < scene.json  # change it with words
npx penumbra-light lamp sign                        # a small piece of markup with a light in it
npx penumbra-light control switch                   # a form's control, cut into the page
npx penumbra-light critique < scene.json            # review its lights
```

`check` exits with 2 when there is an error or a warning, so it can guard a pull request. With a URL it opens the page with your project's Playwright (`npm i -D playwright`; it falls back to an installed Chrome or Edge), compares each line of text with the lighting on and off, and lists what was readable and no longer is, with both contrast ratios and where to look. `--page 390x844` checks a phone's width; only the first screen is read.

## What agents can read

- [`llms.txt`](https://tfishhy.github.io/Penumbra/llms.txt) is the whole API as plain text. It also ships inside the npm package, at `node_modules/penumbra-light/llms.txt`.
- Every docs page has a markdown copy: add `.md` to its address, as in `docs/install.md`.
- The skill itself is in the repo at [`packages/skill/penumbra-depth`](https://github.com/tfishhy/Penumbra/tree/main/packages/skill/penumbra-depth), with three worked examples.
