---
"penumbra-light": patch
---

At night a light's shadow is counted once: a spot a lamp can't reach is lit by everything else (the fill, other lamps, the bounce), exactly as if that lamp were off. Before, the day-time shadow was multiplied on top, so shadows beside lamp-lit cards came out darker than the room's unlit corners, and each spotlight darkened the others' pools. Between day and night (`night` 0..1) the two shadings are blended linearly.
