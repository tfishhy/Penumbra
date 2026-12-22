import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { LAMPS, lampCode } from "./design-lamps.ts";
import { lintHtml } from "./design-lint.ts";

const docs = readFileSync(new URL("../../../docs/lamps.md", import.meta.url), "utf8");

describe("lamps to copy", () => {
  it.each(LAMPS.map((l) => [l.id, l] as const))("%s: the checker finds nothing", (_, lamp) => {
    expect(lintHtml(lamp.html)).toEqual([]);
  });
  it.each(LAMPS.map((l) => [l.id, l] as const))("%s: the docs have it as it is", (id, lamp) => {
    expect(docs).toContain(lamp.title);
    expect(docs).toContain(lamp.html);
    expect(docs).toContain(lamp.css);
    expect(docs).toContain(`images/lamps/${id}.png`);
  });
  it("prints one with all a page needs, and names them when asked for another", () => {
    expect(lampCode("reading-line")).toContain('import "penumbra-light/element"');
    expect(lampCode("sign")).not.toContain("penumbra-light/element");
    expect(() => lampCode("torch")).toThrow(/sign, picture-light/);
  });
});
