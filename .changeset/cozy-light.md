---
"penumbra-light": minor
---

New lighting tools for moody pages. `night` (and `scene.setNight`) turns the page into a room lit by its lights: positioned lights add warm pools that fall off by the inverse-square law, moonlight (directional) lights it evenly, and a sky light fills the dark in its own colour so text stays readable. Lights take `glare` (the light glows where it hangs) and `warmth` (it deepens toward amber as it fades); element lights take `data-glare` and `data-warmth`. `grounded` (and `scene.setGrounded`) makes elements solid blocks, so long shadows start at their base, sharp, and soften toward the tip.
