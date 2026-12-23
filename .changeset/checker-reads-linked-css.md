---
"penumbra-light": patch
---

`penumbra-light check` reads the stylesheets a page links or imports (`<link href="./x.css">`, `import "./x.css"`, CSS modules), so it finds a `box-shadow` there on a lit element, and Vue's bound attributes (`:data-depth`, `:class`, `:style`). `lintHtml` takes their text as `css`, and `linkedStyles` lists them.
