---
"penumbra-light": patch
---

Shading loops only over the lights each screen tile needs: element lights (`data-light`, `data-backlight`) cost nothing outside their reach. Seven backlights now add 3 % to a frame in the software benchmark, down from 37 %.
