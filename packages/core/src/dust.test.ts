import { describe, expect, it } from "vitest";
import { animateLight } from "./animate-light.ts";
import { beamDust } from "./haze-gpu.ts";
import { isAnimated, resolveLight } from "./light.ts";
import { adaptLights } from "./theme.ts";

const dusty = resolveLight({ type: "point", x: 0, y: 0, haze: 0.3, dust: 0.6 });

describe("dust in beams", () => {
  it("needs haze to be seen", () => {
    expect(beamDust([resolveLight({ type: "point", dust: 0.8 })])[0]).toBe(0);
    expect(beamDust([dusty])[0]).toBeCloseTo(0.6);
  });

  it("takes the most dust of the hazy lights, and its drift", () => {
    const more = { ...resolveLight({ type: "spot", haze: 0.2, dust: 0.9 }), dustPhase: 4 };
    expect(beamDust([dusty, more])).toEqual([0.9, 4]);
  });

  it("drifts: animated, its phase the time", () => {
    expect(isAnimated(dusty)).toBe(true);
    expect(animateLight(dusty, 2.5).dustPhase).toBe(2.5);
    expect(isAnimated(resolveLight({ type: "point", haze: 0.3 }))).toBe(false);
  });

  it("holds still under reduced motion", () => {
    const [still] = adaptLights([dusty], { moreContrast: false, reducedMotion: true });
    expect(still?.dustPhase).toBe(0);
    expect(still && isAnimated(still)).toBe(false);
    expect(still && animateLight(still, 7).dustPhase).toBe(0);
    expect(still && beamDust([still])[0]).toBeCloseTo(0.6);
  });
});
