import { describe, expect, it } from "vitest";
import {
  formatFindings,
  LIGHT_TYPES,
  lintHtml,
  MAX_LIGHTS,
  RULES,
  readableMarkup,
  TEXTURE_NAMES,
} from "./design-lint.ts";
import { MAX_LIGHTS as ENGINE_MAX_LIGHTS, type LightInput, resolveLight } from "./light.ts";
import { TEXTURES } from "./texture-names.ts";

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
    expect(ids(`<div data-depth="-6"></div>`)).toEqual([]); // cut in
    expect(ids(`<div data-depth="-40"></div>`)).toEqual(["depth-off-ladder"]);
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

  it("reads <penumbra-light>: types, values, dashes", () => {
    const light = (attrs: string) =>
      lintHtml(`<div><penumbra-light ${attrs}></penumbra-light></div>`);
    expect(light('type="beam" from="bottom" start-up="neon" delay="300" when="view"')).toEqual([]);
    expect(light('type="laser"')[0]?.message).toMatch(/isn't one of/);
    expect(light('start-up="flash"')[0]?.rule).toBe("light-attributes");
    expect(light('startUp="neon"')[0]?.message).toMatch(/write start-up/);
    expect(light('type="cursor" when="view"')[0]?.severity).toBe("warning");
    expect(light('delay="300"')[0]?.message).toMatch(/without a start-up/);
  });

  it("knows every type of light", () => {
    for (const type of LIGHT_TYPES)
      expect(resolveLight({ type } as LightInput).strength).toBeGreaterThan(0);
  });

  it("counts element lights after the scene's own", () => {
    const one = { disable: ["glow-everywhere"] };
    const lights = (n: number) => '<div data-light="#fff"></div>'.repeat(n);
    expect(ids(lights(6), one)).toEqual([]);
    expect(ids(lights(7), one)).toEqual(["too-many-lights"]);
    expect(ids(lights(7), { ...one, sceneLights: 1 })).toEqual([]);
  });

  it("warns about many backlights taking the light slots", () => {
    const backlights = (n: number) => '<div data-depth="8" data-backlight></div>'.repeat(n);
    expect(ids(backlights(3))).toEqual([]);
    const f = lintHtml(backlights(4));
    expect(f.map((x) => x.rule)).toEqual(["backlight-cost"]);
    expect(f[0]?.message).toMatch(/4 backlights take 4 of the 8 light slots/);
    expect(ids(backlights(4), { maxBacklights: 4 })).toEqual([]);
  });

  it("warns about a dark night with no fill (roadmap 20.5)", () => {
    const page = '<div data-depth="8"></div>';
    expect(ids(page)).toEqual([]); // day by default
    expect(ids(page, { night: 0.8, fill: 0.05 })).toEqual(["night-without-fill"]);
    expect(ids(page, { night: 0.8 })).toEqual([]); // the default fill, 0.3
    expect(ids(page, { night: 0.3, fill: 0 })).toEqual([]); // dusk, not night
    expect(lintHtml(page, { night: 0.8, fill: 0.1 })[0]?.message).toMatch(/0\.2–0\.3/);
  });

  it("flags a shape that does nothing where it is", () => {
    const on = (html: string) => ids(html).filter((id) => id === "shape-without-one").length;
    expect(on('<span data-depth="4" data-depth-shape="alpha"><svg></svg></span>')).toBe(1);
    expect(on('<svg data-depth="4" data-depth-shape="text"></svg>')).toBe(1);
    expect(on('<h1 data-depth="4" data-depth-shape="letters">Hi</h1>')).toBe(1);
    for (const fine of [
      '<svg data-depth="4" data-depth-shape="alpha"></svg>',
      '<img alt="" data-depth="4" data-depth-shape="alpha">',
      '<i class="icon" data-depth="4" data-depth-shape="text"></i>',
      '<a href="/" data-depth="4" data-depth-shape="frame">Go</a>',
      '<my-icon data-depth="4" data-depth-shape="alpha"></my-icon>',
    ])
      expect(on(fine), fine).toBe(0);
  });

  it("flags text casting a box, unless it has a shape or a background", () => {
    expect(ids(`<h1 data-depth="4">Hi</h1>`)).toEqual(["text-box-shadow"]);
    expect(ids(`<h1 data-depth="4" data-depth-shape="text">Hi</h1>`)).toEqual([]);
    expect(ids(`<span data-depth="2" style="background: #eee">chip</span>`)).toEqual([]);
    // A styled chip in the page's own CSS, and an empty span (a knob), are shapes.
    const css = "<style>.chip { color: red; background: #eee }</style>";
    expect(ids(`${css}<span class="chip" data-depth="2">New</span>`)).toEqual([]);
    expect(ids(`<span class="knob" data-depth="2"></span>`)).toEqual([]);
    // A class whose CSS is elsewhere: a note, not a warning.
    const [f] = lintHtml(`<span class="tag" data-depth="2">New</span>`);
    expect(f?.severity).toBe("info");
  });

  it("notes raised fields, inline box-shadows and too many levels", () => {
    expect(ids(`<input data-depth="4">`)).toEqual(["field-depth"]);
    expect(ids(`<div data-depth="var(--raise)">A</div>`)).toEqual([]);
    expect(ids(`<sl-input data-depth="4"></sl-input>`)).toEqual(["field-depth"]);
    expect(ids(`<div data-depth="4" style="box-shadow: 0 1px 2px #0003"></div>`)).toEqual([
      "inline-box-shadow",
    ]);
    const levels = [2, 4, 8, 12, 16].map((z) => `<div data-depth="${z}"></div>`).join("");
    expect(ids(levels)).toEqual(["too-many-levels"]);
  });

  it("knows what is cut in, and an inset shadow that could be", () => {
    expect(ids(`<div data-depth="8"><input data-depth="-4"></div>`)).toEqual([]);
    expect(ids(`<button data-depth="6" data-depth-press="-3">Go</button>`)).toEqual([]);
    expect(ids(`<p data-depth="-4">Words</p>`)).toEqual(["text-box-shadow"]);
    const inner = `<input class="rounded shadow-inner">`;
    expect(ids(`<div data-depth="8">${inner}</div>`)).toEqual(["painted-inset"]);
    expect(ids(inner)).toEqual([]); // no lighting on this page
    expect(
      ids(`<div data-depth="8"><i style="box-shadow: inset 0 1px 2px #0003"></i></div>`),
    ).toEqual(["painted-inset"]);
    expect(ids(`<div data-depth="-4" class="shadow-inner"></div>`)).toEqual(["class-shadow"]);
  });

  it("checks a round edge", () => {
    expect(ids(`<div data-depth="8" data-bevel="12"></div>`)).toEqual([]);
    expect(ids(`<div data-depth="8" data-bevel="round"></div>`)).toEqual(["bevel-value"]);
    expect(ids(`<div data-depth="8" data-bevel="90"></div>`)).toEqual(["bevel-value"]);
    expect(ids(`<div data-bevel="12"></div>`)).toEqual(["bevel-value"]);
  });

  it("checks a texture's name", () => {
    expect([...TEXTURE_NAMES]).toEqual([...TEXTURES]);
    expect(ids(`<div data-depth="8" data-texture="fine leather"></div>`)).toEqual([]);
    expect(ids(`<div data-depth="8" data-texture="wood"></div>`)).toEqual(["texture-name"]);
    expect(ids(`<div data-depth="8" data-texture="huge linen"></div>`)).toEqual(["texture-name"]);
  });

  it("finds a paragraph on a textured surface, and lets it lie on a smooth one", () => {
    const long = "Sewn by hand and bound in calf, on paper made for it. ".repeat(3);
    const on = (inner: string) => `<div data-depth="8" data-texture="leather">${inner}</div>`;
    expect(ids(on(`<p>${long}</p>`))).toEqual(["text-on-texture"]);
    expect(ids(on("<p>Field notes</p>"))).toEqual([]);
    expect(ids(on(`<div data-depth="2"><p>${long}</p></div>`))).toEqual([]);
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

  it("finds what an ordinary page brings along: shadow classes, dialogs", () => {
    expect(ids(`<div data-depth="8" class="p-6 dark:shadow-xl"></div>`)).toEqual(["class-shadow"]);
    expect(ids(`<div data-depth="8" className="shadow"></div>`)).toEqual(["class-shadow"]);
    for (const fine of ["shadow-none", "shadow-black/20", "drop-shadow-lg", "text-shadow-sm"])
      expect(ids(`<div data-depth="8" class="${fine}"></div>`)).toEqual([]);
    expect(ids(`<div class="shadow-lg"></div>`)).toEqual([]); // not lit
    expect(ids(`<dialog><div data-depth="4">Save</div></dialog>`)).toEqual(["unlit-dialog"]);
    expect(ids(`<md-dialog><div data-depth="4">Save</div></md-dialog>`)).toEqual(["unlit-dialog"]);
    expect(ids(`<dialog data-depth="24"><div data-depth="4">Save</div></dialog>`)).toEqual([]);
    expect(ids(`<dialog>Nothing lit</dialog>`)).toEqual([]);
    // A library's is a wrapper as large as the screen; its panel is lit by itself.
    expect(ids(`<Dialog open><div data-depth="4">Save</div></Dialog>`)).toEqual([]);
  });

  it("finds a library's own shadow on what is lit", () => {
    expect(ids(`<Card data-depth="8" elevation={3}>a</Card>`)).toEqual(["class-shadow"]);
    expect(ids(`<Card data-depth="8" shadow="sm">a</Card>`)).toEqual(["class-shadow"]);
    expect(ids(`<Card data-depth="8" elevation={0}>a</Card>`)).toEqual([]);
    // Material UI's have one unasked.
    const mui = (jsx: string) =>
      ids(readableMarkup(`import { Card, Button } from "@mui/material";\nconst A = () => ${jsx};`));
    const hover = `data-depth-hover="10" data-depth-press="1"`;
    expect(mui(`<Card data-depth="8">a</Card>`)).toEqual(["class-shadow"]);
    expect(mui(`<Button variant="contained" data-depth="4" ${hover}>a</Button>`)).toEqual([
      "class-shadow",
    ]);
    expect(mui(`<Card elevation={0} data-depth="8">a</Card>`)).toEqual([]);
    expect(mui(`<Card variant="outlined" data-depth="8">a</Card>`)).toEqual([]);
    expect(
      mui(`<Button variant="contained" disableElevation data-depth="4" ${hover}>a</Button>`),
    ).toEqual([]);
    expect(mui(`<Card>not lit</Card>`)).toEqual([]);
    expect(ids(`<Card data-depth="8">another library's</Card>`)).toEqual([]);
    expect(ids(`<div data-depth="8" style="box-shadow: none">a</div>`)).toEqual([]);
  });

  it("looks for a light's switch, and for more than one that runs", () => {
    const sign = (by: string) =>
      `<b data-depth="6" style="background:red" data-light="red" data-light-switch="${by}">Open</b>`;
    expect(ids(`<input type="checkbox" id="open">${sign("#open")}`)).toEqual([]);
    expect(ids(sign("#open, #dim"))).toEqual(["switch-target"]);
    const lap = `<div data-depth="8" data-light="red" data-light-chase="5"></div>`;
    expect(ids(lap)).toEqual([]);
    expect(ids(lap + lap)).toEqual(["chase-many"]);
    const glow = (colors: string, light = 'data-light="red"') =>
      `<div data-depth="8" ${light} data-light-colors="${colors}"></div>`;
    expect(ids(glow("rainbow 12"))).toEqual([]);
    expect(ids(glow("#f00, #00f"))).toEqual([]);
    expect(ids(glow("rainbow 2"))).toEqual(["live-colours"]);
    expect(ids(glow("rainbow 12", ""))).toEqual(["live-colours"]);
    expect(ids(glow("rainbow 12") + glow("rainbow 12"))).toEqual(["live-colours"]);
    expect(
      ids(`<penumbra-light type="point" colors="rainbow" colors-period="1"></penumbra-light>`),
    ).toEqual(["live-colours"]);
    // As React, Vue and Svelte write them.
    const jsx = `<Depth z={8} light="red" lightChase={5}></Depth>`;
    expect(ids(readableMarkup(jsx + jsx))).toEqual(["chase-many"]);
  });
});
