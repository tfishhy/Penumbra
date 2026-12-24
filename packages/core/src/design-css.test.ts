import { describe, expect, it } from "vitest";
import { checkBrief, parseBrief } from "./design-brief.ts";
import { importedStyles, linkedStyles, lintCss, stylesAsMarkup, stylesIn } from "./design-css.ts";
import { cssRules } from "./design-rules.ts";

const rules = (css: string) => lintCss(css).map((f) => `${f.line} ${f.rule}`);

describe("cssRules", () => {
  it("reads blocks, however nested, with their lines", () => {
    const found = cssRules(`.card {
  --lit-depth: 8; /* a card; not { a block } */
  background: url("a;b{c}.png");
  &:hover { --lit-depth: 14 }
  > img { --lit-shape: alpha; }
  @media (min-width: 9em) {
    --lit-depth:
      12;
  }
}`);
    expect(found.map((r) => r.selector)).toEqual([".card", ".card:hover", ".card > img", ".card"]);
    expect(found[0]?.declarations.map((d) => [d.name, d.line])).toEqual([
      ["--lit-depth", 2],
      ["background", 3],
    ]);
    expect(found[3]?.declarations).toEqual([{ name: "--lit-depth", value: "12", line: 7 }]);
  });
});

describe("importedStyles", () => {
  it("finds what a stylesheet takes in, but not for paper or from elsewhere", () => {
    expect(
      importedStyles(`@import "./a.css"; @import url(b.css) screen; @import url("c.css") print;
        @use "tokens"; @forward './d'; /* @import "no.css"; */ // @use "nor"
        @import "https://x.y/z.css"; @import '/root.css'; .a { color: red }`),
    ).toEqual(["./a.css", "b.css", "tokens", "./d"]);
  });
});

describe("linkedStyles", () => {
  it("knows a project's short names", () => {
    expect(
      linkedStyles(`import "@/a.css";\nimport s from "~/b.module.css";\nimport "$lib/c.css";
import "@scope/pkg/d.css";`),
    ).toEqual(["@/a.css", "~/b.module.css", "$lib/c.css"]);
  });
  it("lists the stylesheets beside a page, as it writes them", () => {
    expect(
      linkedStyles(`<link rel="stylesheet" href="./a.css?v=2"><link href=b.css rel="preload stylesheet">
<link rel="stylesheet" href="https://x.com/c.css"><link rel="stylesheet" href="//x.com/c.css">
<link rel="stylesheet" href="/root.css"><link rel="icon" href="d.css">
<link rel="stylesheet" media="print" href="print.css"><link rel="alternate stylesheet" href="e.css">
<!-- <link rel="stylesheet" href="old.css"> --><style src="../f.scss" scoped></style>`),
    ).toEqual(["./a.css", "b.css", "../f.scss"]);
    expect(
      linkedStyles(`import "./a.css";
import s from './b.module.css'
import * as t from "../c.scss";
import React, { useState } from "react";
import { x } from "./x";
import raw from "./raw.css?raw";
import "bootstrap/dist/css/bootstrap.css";
// import "./old.css";
<script>import "./d.css";</script>`),
    ).toEqual(["./a.css", "./b.module.css", "../c.scss", "./d.css"]);
  });
});

describe("lintCss", () => {
  it("has nothing to say of good lighting, or of a stylesheet without any", () => {
    expect(lintCss(".card { --depth: 900; box-shadow: 0 1px 2px #000 }")).toEqual([]);
    expect(
      lintCss(`:root { --raise: 8; --lit-night: 0.6; --lit-texture: fine plaster }
        .card { --lit-depth: var(--raise); --lit-material: gloss; box-shadow: none }
        .field { --lit-depth: -4px; box-shadow: 0 0 0 2px blue }
        .sign { --lit-depth: 6; --lit-light: auto; --lit-hover: calc(var(--raise) * 2) }
        .flat { --lit-depth: none; --lit-material: none; box-shadow: 0 1px 2px #000 }`),
    ).toEqual([]);
  });
  it("finds names and values there aren't, and says which was meant", () => {
    const found = lintCss(".a { --lit-dept: 8 }\n.b { --lit-material: glas; --lit-depth: 4 }");
    expect(found.map((f) => f.rule)).toEqual(["css-property", "css-value"]);
    expect(found[0]?.message).toContain("--lit-depth?");
    expect(found[1]?.message).toContain("Did you mean glass?");
    expect(found[1]?.element).toBe(".b");
  });
  it("applies the rules for markup, in the stylesheet's words", () => {
    const found = lintCss(".a {\n  --lit-depth: 90;\n  --lit-texture: wood;\n}");
    expect(found.map((f) => f.rule).sort()).toEqual(["depth-off-ladder", "texture-name"]);
    for (const f of found) expect(f.message).not.toContain("data-");
    expect(rules(".b { --lit-depth: 8; --lit-hover: 4 }")).toEqual(["1 hover-press-order"]);
  });
  it("knows what belongs on :root", () => {
    expect(rules(":root { --lit-depth: 8 }")).toEqual(["1 css-root"]);
    expect(rules("html.dark { --lit-night: 1 }")).toEqual([]);
    expect(rules(".page { --lit-night: 1 }")).toEqual(["1 css-root"]);
  });
  it("finds a shadow beside the light's own", () => {
    expect(rules(".a { --lit-depth: 8;\n box-shadow: 0 4px 12px #0004 }")).toEqual([
      "2 css-shadow",
    ]);
  });
});

it("reads the styles in a component where they are", () => {
  const vue =
    '<template>\n<p class="a"/>\n</template>\n<style scoped>\n.a { --lit-dept: 1 }\n</style>';
  expect(lintCss(stylesIn(vue)).map((f) => f.line)).toEqual([5]);
});

it("is compared with a project's brief", () => {
  const brief = parseBrief("```penumbra\nheights: 0, 8\nmaterials: gloss\n```");
  if (!brief) throw new Error("no brief");
  const markup = stylesAsMarkup(
    ".a { --lit-depth: 8; --lit-material: gloss }\n\n.b { --lit-depth: 11 }",
  );
  expect(checkBrief(markup, brief).map((f) => f.line)).toEqual([3]);
});
