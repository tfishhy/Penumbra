---
"penumbra-light": patch
---

A GPU device lost while the page runs (driver reset, GPU process crash) now falls back to the CSS renderer, keeping the scene's lights and settings, and `scene.mode` becomes `"css"`. A worker blocked by a strict Content-Security-Policy falls back to the main thread instead of rejecting `scene.ready`. Lights past the 8 a scene can draw are reported once with a console warning.
