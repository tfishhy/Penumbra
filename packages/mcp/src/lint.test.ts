import { MAX_LIGHTS as ENGINE_MAX_LIGHTS } from "penumbra-light";
import { describe, expect, it } from "vitest";
import { formatFindings, lintHtml, MAX_LIGHTS, RULES } from "./lint.ts";

const ids = (html: string, opts?: Parameters<typeof lintHtml>[1]) =>
  lintHtml(html, opts).map((f) => f.rule);

describe("lint_depth rules", () => {
  it("each have a unique id, a severity and a summary", () => {
    const seen = new Set(RULES.map((r) => r.id));
    expect(seen.size).toBe(RULES.length);
    for (const r of RULES) {
      expect(r.id).toMatch(/^[a-z]+(-[a-z]+)*$/);
      expect(["error", "warning", "info"]).toContain(r.severity);
      expect(r.summary.length).toBeGreaterThan(10);
    }
  });

  it("uses the engine's light limit", () => {
    expect(MAX_LIGHTS).toBe(ENGINE_MAX_LIGHTS);
  });

  it("passes clean markup", () => {
    const clean = `<div data-depth="8"><button data-depth="4" data-depth-hover="10" data-depth-press="1">Buy</button></div>`;
    expect(lintHtml(clean)).toEqual([]);
    expect(formatFindings([])).toMatch(/No depth problems/);
  });

  it("flags heights off the ladder", () => {
    expect(ids(`<div data-depth="80"></div>`)).toEqual(["depth-off-ladder"]);
    expect(ids(`<div data-depth="-2"></div>`)).toEqual(["depth-off-ladder"]);
    expect(ids(`<div data-depth="high"></div>`)).toEqual(["depth-off-ladder"]);
    expect(ids(`<div data-depth="8" data-depth-hover="90" data-depth-press="1"></div>`)).toContain(
      "depth-off-ladder",
    );
  });

  it("flags stacks past 64 and children written as absolute heights", () => {
    const f = lintHtml(`<div data-depth="40"><div data-depth="40"></div></div>`);
    expect(f.map((x) => x.rule).sort()).toEqual(["nested-absolute", "stack-too-high"]);
    expect(f.find((x) => x.rule === "nested-absolute")?.message).toMatch(/write 0/);
    // A card on a low sidebar is a normal pattern.
    expect(ids(`<aside data-depth="2"><div data-depth="8"></div></aside>`)).toEqual([]);
    // A button at 12 in a card at 8: probably meant 12 above the page.
    expect(ids(`<div data-depth="8"><div data-depth="12"></div></div>`)).toEqual([
      "nested-absolute",
    ]);
  });

  it("flags hover that sinks and press that rises", () => {
    expect(ids(`<div data-depth="8" data-depth-hover="4" data-depth-press="12"></div>`)).toEqual([
      "hover-press-order",
      "hover-press-order",
    ]);
  });

  it("counts element lights after the scene's own", () => {
    const lights = (n: number) => '<div data-light="#fff"></div>'.repeat(n);
    expect(ids(lights(6))).toEqual([]);
    expect(ids(lights(7))).toEqual(["too-many-lights"]);
    expect(ids(lights(7), { sceneLights: 1 })).toEqual([]);
  });

  it("warns about the cost of many backlights", () => {
    const backlights = (n: number) => '<div data-depth="8" data-backlight></div>'.repeat(n);
    expect(ids(backlights(3))).toEqual([]);
    const f = lintHtml(backlights(4));
    expect(f.map((x) => x.rule)).toEqual(["backlight-cost"]);
    expect(f[0]?.message).toMatch(/4 backlights, about \+22% GPU/);
    expect(ids(backlights(4), { maxBacklights: 4 })).toEqual([]);
  });

  it("flags text casting a box, unless it has a shape or a background", () => {
    expect(ids(`<h1 data-depth="4">Hi</h1>`)).toEqual(["text-box-shadow"]);
    expect(ids(`<h1 data-depth="4" data-depth-shape="text">Hi</h1>`)).toEqual([]);
    expect(ids(`<span data-depth="2" style="background: #eee">chip</span>`)).toEqual([]);
  });

  it("notes raised fields, inline box-shadows and too many levels", () => {
    expect(ids(`<input data-depth="4">`)).toEqual(["field-depth"]);
    expect(ids(`<div data-depth="4" style="box-shadow: 0 1px 2px #0003"></div>`)).toEqual([
      "inline-box-shadow",
    ]);
    const levels = [2, 4, 8, 12, 16].map((z) => `<div data-depth="${z}"></div>`).join("");
    expect(ids(levels)).toEqual(["too-many-levels"]);
  });

  it("suggests hover and press for raised buttons and links", () => {
    const f = lintHtml(`<a href="/" data-depth="4">Go</a><input type="submit" data-depth="4">`);
    expect(f.map((x) => x.rule)).toEqual(["interactive-no-hover", "interactive-no-hover"]);
    expect(f[0]?.severity).toBe("info");
    expect(f[0]?.message).toMatch(/data-depth-hover="10" data-depth-press="1"/);
  });

  it("can switch rules off, and reports lines", () => {
    const html = `<main>\n  <button data-depth="4">x</button>\n</main>`;
    expect(lintHtml(html)[0]).toMatchObject({ line: 2, element: "<button>" });
    expect(ids(html, { disable: ["interactive-no-hover"] })).toEqual([]);
    expect(formatFindings(lintHtml(html))).toMatch(
      /\[info\] interactive-no-hover line 2 <button>:/,
    );
  });
});
