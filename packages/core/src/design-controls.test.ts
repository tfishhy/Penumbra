import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { CONTROLS, controlCode } from "./design-controls.ts";
import { lintHtml } from "./design-lint.ts";

const docs = readFileSync(new URL("../../../docs/controls.md", import.meta.url), "utf8");

describe("controls to copy", () => {
  it.each(CONTROLS.map((l) => [l.id, l] as const))("%s: the checker finds nothing", (_, lamp) => {
    expect(lintHtml(lamp.html)).toEqual([]);
  });
  it.each(CONTROLS.map((l) => [l.id, l] as const))("%s: the docs have it as it is", (id, lamp) => {
    expect(docs).toContain(lamp.title);
    expect(docs).toContain(lamp.html);
    expect(docs).toContain(lamp.css);
    expect(docs).toContain(`images/controls/${id}.png`);
  });
  it("prints one with all a page needs, and names them when asked for another", () => {
    expect(controlCode("switch")).toContain("createScene(");
    expect(() => controlCode("knob")).toThrow(/field, switch/);
  });
  it.each(CONTROLS.map((c) => [c.id, c] as const))("%s: the browser's own, and named", (_, c) => {
    expect(c.html).toMatch(/<input|<button|role="progressbar"/);
    expect(c.html).not.toContain("onclick");
    // What is drawn over an input that can't be seen has to show its focus.
    if (/opacity: 0;/.test(c.css) && c.html.includes("<input"))
      expect(c.css).toContain(":has(:focus-visible)");
  });
});
