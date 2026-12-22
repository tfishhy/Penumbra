import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { CUTS, cutCode } from "./design-cuts.ts";
import { lintHtml } from "./design-lint.ts";

const docs = readFileSync(new URL("../../../docs/cut-outs.md", import.meta.url), "utf8");

describe("cut-outs to copy", () => {
  it.each(CUTS.map((l) => [l.id, l] as const))("%s: the checker finds nothing", (_, lamp) => {
    expect(lintHtml(lamp.html)).toEqual([]);
  });
  it.each(CUTS.map((l) => [l.id, l] as const))("%s: the docs have it as it is", (id, lamp) => {
    expect(docs).toContain(lamp.title);
    expect(docs).toContain(lamp.html);
    expect(docs).toContain(lamp.css);
    expect(docs).toContain(`images/cut-outs/${id}.png`);
  });
  it("prints one with all a page needs, and names them when asked for another", () => {
    expect(cutCode("stamp")).toContain("createScene(");
    expect(() => cutCode("heart")).toThrow(/ticket, stamp/);
  });
});
