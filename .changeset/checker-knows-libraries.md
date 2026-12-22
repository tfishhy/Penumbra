---
"penumbra-light": patch
---

The checker no longer asks for `data-depth` on a component library's `<Dialog>` or complains of `box-shadow: none`, and names a library's own shadow (`elevation={3}`, `shadow="sm"`) on what is lit. In a file that imports Material UI it names the shadow its cards and contained buttons have unasked.
