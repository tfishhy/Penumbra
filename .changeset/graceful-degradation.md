---
"penumbra-light": minor
---

Quality "auto" degrades gracefully: below low it turns bounce light off, then haze, and a page still over budget is drawn only every Nth frame so it keeps 60 fps. `stats()` reports `effectsOff` and `drawInterval`.
