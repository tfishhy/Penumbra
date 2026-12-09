import { describe, expect, it } from "vitest";
import { DEFAULT_LIGHT, shadowStep } from "./light.ts";

const light = (angle: number, elevation: number) => ({ ...DEFAULT_LIGHT, angle, elevation });

describe("shadowStep", () => {
  it("points along the CSS angle (0 = up, clockwise)", () => {
    const [ux, uy] = shadowStep(light(0, 45));
    expect(ux).toBeCloseTo(0);
    expect(uy).toBeCloseTo(-1);
    const [rx, ry] = shadowStep(light(90, 45));
    expect(rx).toBeCloseTo(1);
    expect(ry).toBeCloseTo(0);
  });

  it("casts the default light's shadows toward the bottom-right", () => {
    const [x, y] = shadowStep(DEFAULT_LIGHT);
    expect(x).toBeGreaterThan(0);
    expect(y).toBeGreaterThan(0);
    expect(x).toBeCloseTo(y);
  });

  it("has length cot(elevation): 1 at 45°, 0 overhead, longer when low", () => {
    expect(Math.hypot(...shadowStep(light(135, 45)))).toBeCloseTo(1);
    expect(Math.hypot(...shadowStep(light(135, 90)))).toBeCloseTo(0);
    expect(Math.hypot(...shadowStep(light(135, 20)))).toBeCloseTo(1 / Math.tan(Math.PI / 9));
  });

  it("clamps elevation so a horizon-level sun stays finite", () => {
    expect(Number.isFinite(Math.hypot(...shadowStep(light(135, 0))))).toBe(true);
  });
});
