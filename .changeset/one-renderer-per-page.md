---
"penumbra-light": minor
---

A page downloads only the renderer it uses. Without WebGPU that is 18.5 KB gzipped instead of 40; with it, 10 KB sit in your app's bundle and the rest loads while the browser finds a GPU. If that part fails to load, the page gets the CSS fallback.
