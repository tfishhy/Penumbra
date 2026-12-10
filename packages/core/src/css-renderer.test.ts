import { describe, expect, it } from "vitest";
import { cssShadow, fallbackStylesheet } from "./css-renderer.ts";
import { type Light, resolveLight, shadowStep } from "./light.ts";
import { MATERIALS } from "./material.ts";

const sun = resolveLight({
  type: "directional",
  angle: 135,
  elevation: 40,
  softness: 0.5,
  strength: 0.4,
});
const sky = resolveLight({ type: "ambient", spread: 1, strength: 0.2 });

describe("cssShadow", () => {
  it("offsets and blurs like the engine's directional shadow", () => {
    const [sx, sy] = shadowStep(sun as Extract<Light, { type: "directional" }>);
    // Offset = gap × shadowStep; CSS blur radius = 2σ, σ = gap × softness.
    const expected = `${Math.round(sx * 8 * 10) / 10}px ${Math.round(sy * 8 * 10) / 10}px 8px rgb(0 0 0 / 0.4)`;
    expect(cssShadow(8, 1, [sun])).toBe(expected);
  });

  it("uses the light's shadow colour", () => {
    expect(cssShadow(8, 1, [{ ...sky, shadowColor: "#0a1226" }])).toBe(
      "0px 0px 16px rgb(10 18 38 / 0.2)",
    );
  });

  it("adds a centred contact shadow per sky light", () => {
    expect(cssShadow(8, 1, [sky])).toBe("0px 0px 16px rgb(0 0 0 / 0.2)");
    expect(cssShadow(8, 1, [sun, sky]).split(", rgb").length).toBe(1); // one list...
    expect(cssShadow(8, 1, [sun, sky]).match(/px rgb/g)).toHaveLength(2); // ...of two shadows
  });

  it("slides a graded sky's shadow down, as the engine does", () => {
    // 10 px up, gradient 1: 0.3 px per px of height.
    expect(cssShadow(10, 1, [{ ...sky, gradient: 1 } as Light])).toBe(
      "0px 3px 20px rgb(0 0 0 / 0.2)",
    );
  });

  it("is transparent (not 'none') when nothing casts, so it can start a list", () => {
    expect(cssShadow(0, 1, [sun])).toBe("0 0 #0000");
    expect(cssShadow(8, 0, [sun])).toBe("0 0 #0000");
    // Lamps and cursor lights have no CSS equivalent.
    expect(
      cssShadow(8, 1, [resolveLight({ type: "point" }), resolveLight({ type: "cursor" })]),
    ).toBe("0 0 #0000");
  });

  it("scales the darkness by how much light the material blocks", () => {
    const glass = 1 - MATERIALS.glass.transmission;
    expect(cssShadow(8, glass, [sun])).toContain(
      `rgb(0 0 0 / ${Math.round(0.4 * glass * 100) / 100})`,
    );
  });
});

describe("fallbackStylesheet", () => {
  it("writes plain depth rules before the material rules that override them", () => {
    const css = fallbackStylesheet(
      [
        ["8", "glass"],
        ["8", ""],
        ["4", "gloss"],
      ],
      [sun],
      0,
    );
    const plain8 = css.indexOf(':where([data-depth="8"])');
    const glass8 = css.indexOf(':where([data-depth="8"][data-material="glass"])');
    expect(plain8).toBeGreaterThan(-1);
    expect(glass8).toBeGreaterThan(plain8);
    // Gloss blocks all light: the plain depth rule covers it.
    expect(css).toContain(':where([data-depth="4"])');
    expect(css).not.toContain('[data-material="gloss"]');
  });

  it("ignores depths that aren't plain numbers (nothing unescaped reaches a selector)", () => {
    const css = fallbackStylesheet(
      [
        ['8"] *{x:y}', ""],
        ["calc(4px)", ""],
      ],
      [sun],
      0,
    );
    expect(css).not.toContain("x:y");
    expect(css).not.toContain("calc");
  });

  it("adds the emissive glow last, only while bounce is on", () => {
    expect(fallbackStylesheet([["4", "emissive"]], [sun], 0)).not.toContain("emissive");
    const css = fallbackStylesheet([["4", "emissive"]], [sun], 1);
    expect(css.lastIndexOf("emissive")).toBeGreaterThan(css.indexOf(':where([data-depth="4"])'));
    expect(css).toContain("var(--penumbra-glow");
  });
});
