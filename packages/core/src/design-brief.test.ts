import { describe, expect, it } from "vitest";
import { checkBrief, parseBrief, writeBrief } from "./design-brief.ts";
import { composeDirection, DIRECTIONS } from "./design-directions.ts";
import { readableMarkup } from "./design-lint.ts";

const BRIEF = `# Lighting

A brass lamp over the painting.

\`\`\`penumbra
lights: beam, ambient
heights: 10 hero, 6 card, 4 button
materials: paper, metal
colours: 3000K, #b9c6dc, rgb(255, 106, 61)
\`\`\`
`;
const brief = parseBrief(BRIEF);
if (!brief) throw new Error("no brief");

// A page that keeps to it: markup, and a scene in the same file.
const PAGE = `<section class="hero" data-depth="10" data-material="paper">
  <button data-depth={4} data-material="metal" data-emission="#ff6a3d">Go</button>
</section>
<div class="card" data-depth="6"></div>
<script type="module">
  import { createScene } from "penumbra-light";
  // Not { type: "point" }: a gallery lamp.
  createScene({ lights: [
    { type: "beam", x: 10, y: 10, temperature: 3000 },
    { type: "ambient", color: "#b9c6dc" },
  ] });
</script>`;
const check = (page: string) => checkBrief(readableMarkup(page), brief);

describe("the brief in LIGHTING.md", () => {
  it("is read from its block", () => {
    expect(brief).toEqual({
      lights: ["beam", "ambient"],
      heights: [10, 6, 4],
      materials: ["paper", "metal"],
      colors: ["3000K", "#b9c6dc", "rgb(255, 106, 61)"],
    });
    expect(parseBrief("# Lighting\n\nJust words.")).toBeNull();
  });

  it("a page that follows it is clean", () => {
    expect(check(PAGE)).toEqual([]);
  });

  it.each([
    ["a card at another height", 'data-depth="6"', 'data-depth="12"', "brief-height", 4],
    ["another material", 'data-material="paper"', 'data-material="glass"', "brief-material", 1],
    ["a glow in another colour", "#ff6a3d", "#7c5cff", "brief-color", 2],
    ["a lamp in another colour", "temperature: 3000", "temperature: 6500", "brief-color", 9],
    ["a sky in another colour", 'color: "#b9c6dc"', 'color: "#ff0000"', "brief-color", 10],
    [
      "a second source",
      '{ type: "ambient"',
      '{ type: "point" },\n    { type: "ambient"',
      "brief-light",
      10,
    ],
    [
      "a second beam",
      '{ type: "ambient"',
      '{ type: "beam" },\n    { type: "ambient"',
      "brief-light",
      10,
    ],
    [
      "an element that shines",
      '<div class="card"',
      '<div class="card" data-light',
      "brief-light",
      4,
    ],
  ])("reports %s, by name and line", (_, from, to, rule, line) => {
    expect(PAGE).toContain(from);
    const found = check(PAGE.replace(from, to));
    expect(found).toMatchObject([{ rule, line, severity: "warning" }]);
  });

  it("leaves alone what isn't a scene, or can't be read", () => {
    expect(check('<script>chart({ type: "area", color: "#123456" })</script>')).toEqual([]);
    expect(
      check('<div data-depth="6" data-light="var(--brand)"></div>').map((f) => f.rule),
    ).toEqual(["brief-light"]);
    expect(checkBrief(PAGE, {})).toEqual([]);
  });

  it("is written for every direction, which then follows it", () => {
    for (const d of DIRECTIONS) {
      const c = composeDirection(d.id, { width: 1280, height: 800 });
      if (!c) throw new Error("not composed");
      const own = parseBrief(writeBrief(c.options, d.elements));
      const html = Object.values(d.elements)
        .map(
          (a) =>
            `<div ${Object.entries(a)
              .map(([k, v]) => `${k}="${v}"`)
              .join(" ")}></div>`,
        )
        .join("");
      const page = `${html}<script>createScene(${JSON.stringify(c.options)})</script>`;
      expect(own?.heights?.length, d.id).toBe(3);
      expect(checkBrief(page, own ?? {}), d.id).toEqual([]);
    }
  });
});
