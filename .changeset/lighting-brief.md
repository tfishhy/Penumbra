---
"penumbra-light": minor
---

A lighting brief the checker reads. Put a `penumbra` block in `LIGHTING.md` (the lights, heights, materials and colours in use; `npx penumbra-light directions <id>` prints one), and `npx penumbra-light check src/` also reports what leaves it: a card at another height, a second source of light, a colour from nowhere. From code: `writeBrief`, `parseBrief`, `checkBrief`.
