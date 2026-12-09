import { describe, expect, it } from "vitest";
import { lightingScale, lightingSize } from "./quality.ts";

describe("quality", () => {
  it("maps presets to lighting scales", () => {
    expect(lightingScale("high")).toBe(1);
    expect(lightingScale("medium")).toBe(0.5);
    expect(lightingScale("low")).toBe(0.25);
    expect(lightingScale("auto")).toBe(0.5);
  });

  it("rounds the lighting buffer up so it covers the whole canvas", () => {
    expect(lightingSize(1281, 719, 0.5)).toEqual([641, 360]);
    expect(lightingSize(3, 3, 0.25)).toEqual([1, 1]);
    expect(lightingSize(1, 1, 0.25)).toEqual([1, 1]);
  });
});
