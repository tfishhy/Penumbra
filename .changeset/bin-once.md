---
"penumbra-light": patch
---

Faster light binning: each element's area of influence is worked out once per frame, not once per tile (about 10× less binning time with many lights).
