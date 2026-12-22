import { SourceMap } from "node:module";
import { describe, expect, it } from "vitest";
import { compact, eager } from "../scripts/compact.ts";

describe("compact (the published files' indentation)", () => {
  it("takes indentation and region lines, and leaves template literals", () => {
    const code = "//#region a\nfunction f() {\n\treturn `a\n\t\tb`;\n}\n//#endregion\n";
    expect(compact(code).code).toBe("function f() {\nreturn `a\n\t\tb`;\n}\n");
  });

  it("keeps the marks bundlers drop unused code by", () => {
    expect(compact("\tconst m = /* @__PURE__ */ new Map();").code).toBe(
      "const m = /* @__PURE__ */ new Map();",
    );
  });

  it("moves the source map with the code", () => {
    // Line 1: column 0 → source 0:0. Line 2 (two tabs in): column 2 →
    // source 1:4, column 9 → source 1:11.
    const mappings = "AAAA;EACI,OAAO";
    const code = "f();\n\t\treturn (1);";
    const where = (m: string, line: number, column: number) => {
      const map = new SourceMap({
        version: 3,
        file: "a.js",
        sources: ["a.ts"],
        sourcesContent: [""],
        names: [],
        mappings: m,
        sourceRoot: "",
      });
      const e = map.findEntry(line, column) as { originalLine: number; originalColumn: number };
      return [e.originalLine, e.originalColumn];
    };
    expect(where(mappings, 1, 9)).toEqual([1, 11]);
    const out = compact(code, mappings);
    expect(out.code).toBe("f();\nreturn (1);");
    expect(where(out.mappings, 1, 0)).toEqual([1, 4]);
    expect(where(out.mappings, 1, 7)).toEqual([1, 11]);
  });
});

describe("eager (which files keep their marks)", () => {
  it("follows static imports from the entries, and leaves out what only import() loads", () => {
    const files = new Map([
      ["index.js", ["scene-Ab12_-9z.js"]],
      ["react.js", []],
      ["scene-Ab12_-9z.js", ["shared-00000000.js"]],
      ["shared-00000000.js", []],
      ["webgpu-Zz34aaaa.js", ["scene-Ab12_-9z.js", "own-11111111.js"]],
      ["own-11111111.js", []],
    ]);
    expect([...eager(files)].sort()).toEqual([
      "index.js",
      "react.js",
      "scene-Ab12_-9z.js",
      "shared-00000000.js",
    ]);
  });
});
