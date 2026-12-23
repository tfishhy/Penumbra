import { describe, expect, it } from "vitest";
import { animateLight } from "./animate-light.ts";
import { isAnimated, type LightInput, resolveLight, type TubeLight } from "./light.ts";
import { parseColor } from "./material.ts";
import { adaptLights } from "./theme.ts";

describe("a light that goes through colours (roadmap 95.1)", () => {
  const lamp = (over: object = {}) =>
    resolveLight({ type: "point", x: 0, y: 0, colorsPeriod: 10, ...over } as LightInput);
  const at = (over: object, t: number) => animateLight(lamp(over), t).color ?? "";
  const two = { colors: "#ff0000, rgb(0, 0, 255)" };

  it("is each of them in turn, and comes round", () => {
    expect(at(two, 0)).toBe("#ff0000");
    expect(at(two, 5)).toBe("#0000ff");
    expect(at(two, 10)).toBe("#ff0000");
    // On the way it is neither, and no darker than the darker of them.
    const [r = 0, , b = 0] = parseColor(at(two, 2.5)) ?? [];
    expect(Math.min(r, b)).toBeGreaterThan(0.3);
  });

  it("keeps white white", () => expect(at({ colors: "#ffffff, #ffffff" }, 3)).toBe("#ffffff"));

  it("goes round the rainbow without a jump, or a grey", () => {
    let last = parseColor(at({ colors: "rainbow" }, 0)) ?? [0, 0, 0];
    for (let t = 0.1; t <= 10; t += 0.1) {
      const now = parseColor(at({ colors: "rainbow" }, t)) ?? [0, 0, 0];
      expect(Math.max(...now.map((v, i) => Math.abs(v - (last[i] ?? 0))))).toBeLessThan(0.12);
      expect(Math.max(...now) - Math.min(...now)).toBeGreaterThan(0.3);
      last = now;
    }
  });

  it("flows along a tube: the far end is where the near one was", () => {
    const tube = lamp({ type: "tube", x1: 0, y1: 0, x2: 9, y2: 0, colors: "rainbow" });
    const end = (animateLight(tube, 5) as TubeLight).colorEnd;
    expect(end).toBe(animateLight(tube, 2).color);
    expect(end).not.toBe(animateLight(tube, 5).color);
  });

  it("never flashes, and holds still for those who ask for less motion", () => {
    expect(at({ ...two, colorsPeriod: 0.01 }, 0.5)).toBe("#0000ff"); // a second a round
    const [still] = adaptLights([lamp({ ...two, color: "#abcdef" })], {
      moreContrast: false,
      reducedMotion: true,
    });
    expect(still && isAnimated(still)).toBe(false);
    expect(still?.color).toBe("#abcdef");
  });

  it("stays as it is with no colour it knows", () =>
    expect(at({ colors: "nonsense", color: "#abcdef" }, 3)).toBe("#abcdef"));
});
