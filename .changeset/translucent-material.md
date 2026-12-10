---
"penumbra-light": minor
---

New `data-material="translucent"`: lets light through diffusely, for a lighter shadow in its colour and a glow from low light. Shadow opacity now uses `lightThrough()` (the larger of transmission and translucency), also in the CSS fallback.
