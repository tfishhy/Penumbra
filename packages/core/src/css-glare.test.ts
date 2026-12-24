import { describe, expect, it } from "vitest";
import { airAt, capsule, glowAt, glowsOf, hazeOf } from "./css-glare.ts";
import { type LightInput, resolveLight } from "./light.ts";

const glows = (...lights: object[]) =>
  glowsOf(
    lights.map((l) => resolveLight(l as LightInput)),
    { x: 7, y: 9 },
  );

describe("a light's glow", () => {
  it("is brightest at the light, a third of that at the halo's size, and ends", () => {
    expect(glowAt(0, 6, 70, 3)).toEqual({ halo: 1, core: 1 });
    expect(glowAt(70, 6, 70, 3).halo).toBeCloseTo(2 ** -1.5, 1);
    expect(glowAt(70, 6, 70, 3).core).toBeLessThan(1e-6);
    expect(glowAt(560, 6, 70, 3).halo).toBe(0);
  });
  it("is where the light hangs, along a tube and in both its colours", () => {
    const [tube] = glows({
      type: "tube",
      x1: 100,
      y1: 100,
      x2: 400,
      y2: 500,
      color: "#ff0000",
      colorEnd: "#0000ff",
      glare: 0.5,
      intensity: 3,
    });
    expect(tube).toMatchObject({ x: 250, y: 300, length: 500, from: [1, 0, 0], to: [0, 0, 1] });
    expect(tube?.turn).toBeCloseTo(53.13);
    expect(tube?.g).toBe(0.5); // no brighter for an intensity over 1
    expect(glows({ type: "cursor", glare: 1 })[0]).toMatchObject({ x: 7, y: 9, length: 0 });
  });
  it("is only there with a glare, and for what is on the page", () => {
    expect(
      glows({ type: "point" }, { type: "directional", glare: 1 }, { type: "ambient" }),
    ).toEqual([]);
    expect(glows({ type: "overhead", glare: 1 })).toEqual([]);
  });
});

it("a capsule is a circle for a lamp, and three parts that meet for a tube", () => {
  const at = (r: number) => 1 - r / 100;
  expect(capsule(0, 100, at)).toMatch(
    /^radial-gradient\(circle 100px at center, rgb\(0 0 0 \/ 1\) 0px/,
  );
  const [left = "", middle = "", right = ""] = capsule(300, 100, at).split(/, (?=radial|linear)/);
  expect(left).toContain("0 0 / 100px 100%");
  expect(middle).toContain("100px 0 / 300px 100%");
  expect(right).toContain("100% 0 / 100px 100%");
  expect(middle).toContain("rgb(0 0 0 / 1) 100px"); // brightest along the middle
});

describe("a light's haze (roadmap 109.2)", () => {
  it("falls off as h² / (h² + d²), where the lamp's pool does by its power of 3/2", () => {
    const h = 180;
    for (const d of [0, 90, 180, 500]) {
      const pool = (1 + (d / h) ** 2) ** -1.5;
      expect(airAt(0.5, pool)).toBeCloseTo((0.3 * h * h) / (h * h + d * d));
    }
  });
  it("is the light's full colour, as opaque as it is bright", () => {
    const shape = { color: [0.5, 0.25, 0], haze: 1, make: (p: (e: number) => string) => p(1) };
    expect(hazeOf([shape as never])).toEqual(["rgb(255 128 0 / 0.3)"]);
  });
});
