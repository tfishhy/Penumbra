import { describe, expect, it } from "vitest";
import { SHADOW_FLOOR, shadowFloor } from "./shadow-pass.ts";

describe("shadowFloor", () => {
  it("lets shadows darken fully on light pages", () => {
    expect(shadowFloor([1, 1, 1])).toBe(0);
    expect(shadowFloor([0.95, 0.94, 0.9])).toBe(0);
  });

  it("keeps most of the colour under a shadow on near-black pages", () => {
    // #121218, the lab's dark page: L* ≈ 5.
    expect(shadowFloor([18 / 255, 17 / 255, 23 / 255])).toBeGreaterThan(0.69);
    expect(shadowFloor([0, 0, 0])).toBe(SHADOW_FLOOR);
  });

  it("eases between the two", () => {
    const mid = shadowFloor([0.35, 0.35, 0.35]); // luminance ≈ 0.1
    expect(mid).toBeGreaterThan(0.1);
    expect(mid).toBeLessThan(SHADOW_FLOOR);
  });
});
