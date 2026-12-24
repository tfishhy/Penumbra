---
"penumbra-light": patch
---

`penumbra-light check` follows `@import`, `@use` and `@forward` from the stylesheets it reads, finds those imported by a short name (`@/x.css`, `~/x.css`, `$lib/x.css`), and reads Svelte's `class:name` and `style:name`.
