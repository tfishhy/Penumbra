# Penumbra skills

`penumbra-depth/` is an agent skill that teaches an AI assistant to light a UI with Penumbra by each element's role: heights, materials, hover and press, and when to add a light. It has three worked examples (`examples/`).

To install it, run `npx penumbra-light skill` in your project root (add `--global` for every project). It copies the skill into `.agents/skills/` and `.claude/skills/`, and into the skills folder of any other agent the project uses (`.cursor`, `.github`, `.gemini` and so on). Running it again updates it. You can also copy the folder by hand. The dev app renders each example at `/skill.html?example=dashboard|modal|landing`, and `skill.spec.ts` checks they light up.
