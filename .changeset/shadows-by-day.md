---
"penumbra-light": patch
---

Without WebGPU, shadows by day are where the light is. A card half in a spotlight casts only in its cone, a wide card under the cursor has no dark ring beyond the light, and with several lights each shadow is filled by the others, as with WebGPU. Long shadows of a low sun (the `sunset` preset) stay on the page and off the next card. The shadow of a tube is as dark at its end as at the card. Elements cut by `clip-path` or `mask` have shadows from the cursor, tubes, panels and bars too, as large as the lamp makes them. In the light of one of several spotlights the others are missing (the `gallery` preset on a dark page was far too bright). What stands in a hazy light leaves a dark shaft behind it, and beside a spotlight a page gets as dark towards the evening as with WebGPU.
