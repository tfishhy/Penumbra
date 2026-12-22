import { describe, expect, it } from "vitest";
import { haloOf } from "./css-glow.ts";
import { fallbackStylesheet } from "./css-renderer.ts";
import { colorsIn } from "./material.ts";

describe("the halo of an element that is a light, in CSS", () => {
  it("reads one colour or two, in any notation", () => {
    expect(colorsIn("#ff4fa0 #4f8bff")).toEqual(["#ff4fa0", "#4f8bff"]);
    expect(colorsIn(" rgb(255 0 0 / 0.5)  hsl(20, 50%, 50%) red")).toEqual([
      "rgb(255 0 0 / 0.5)",
      "hsl(20, 50%, 50%)",
    ]);
    expect(colorsIn("")).toEqual([]);
  });
  /** The list, split where shadows end (not inside a color-mix). */
  const list = (s: string) => s.split(/, (?=(?:-?[\d.]+(?:px|em)?|0) )/);
  it("is a rim in a halo in a pool; none of a rim for a backlight", () => {
    expect(list(haloOf(["red"], [0.5, 40], "box"))).toHaveLength(3);
    expect(list(haloOf(["red"], [0.5, 40], "behind"))).toHaveLength(2);
    expect(haloOf(["red"], [0.5, 40], "box")).toContain("0px 0 40px 5px");
  });
  it("leans two colours to their own sides", () => {
    const [, left, right] = list(haloOf(["red", "blue"], [1, 50], "box"));
    expect(left).toMatch(/^-15px .*red/);
    expect(right).toMatch(/^15px .*blue/);
  });
  it("makes shadows letters can have: no spread", () => {
    for (const shadow of list(haloOf(["red", "blue"], [1, 50], "letters")))
      expect(shadow).toMatch(/^\S+ 0 \S+ color-mix/);
  });
  it("is a chain of filters for a shape, its face with it", () => {
    const filters = haloOf(["red", "blue"], [1, 60], "shape");
    expect(filters).toMatch(/^brightness\(calc\(0\.35 \+ 0\.65 \* var\(--penumbra-lit\)\)\)/);
    expect(filters.match(/drop-shadow\(/g)).toHaveLength(4);
  });
  it("follows how far the light is on", () => {
    expect(haloOf(["red"], [], "box").match(/var\(--penumbra-lit\)/g)).toHaveLength(3);
  });
});

describe("the fallback's stylesheet with lights among its elements", () => {
  const sheet = (shining: boolean) =>
    fallbackStylesheet([["8", "emissive"]], [], 1, false, shining).split("\n");
  it("adds rules for them, and leaves every other element's as they were", () => {
    const [plain, shining] = [sheet(false), sheet(true)];
    expect(shining.filter((rule) => !rule.includes("--penumbra-light"))).toEqual(plain);
    for (const rule of shining.filter((r) => r.includes("var(--penumbra-light")))
      expect(rule).toMatch(
        /^:where\(.*:is\(\[data-light\].*(-shadow|filter): var\(--penumbra-light/,
      );
  });
});
