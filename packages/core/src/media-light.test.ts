import { describe, expect, it } from "vitest";
import { averageRgb, colorMoved } from "./media-light.ts";

describe("media lights (roadmap 12.2)", () => {
  it("average what the element shows, weighted by alpha", () => {
    // Red opaque, blue opaque, green fully transparent: purple.
    const px = [255, 0, 0, 255, 0, 0, 255, 255, 0, 255, 0, 0];
    expect(averageRgb(px)).toEqual([0.5, 0, 0.5]);
    // Half-transparent white counts half as much as opaque black.
    const [r] = averageRgb([0, 0, 0, 255, 255, 255, 255, 128]) ?? [];
    expect(r).toBeCloseTo(128 / 383, 3);
  });

  it("shine nothing of their own when fully transparent (the element's colour stands in)", () => {
    expect(averageRgb([10, 20, 30, 0, 40, 50, 60, 0])).toBeNull();
  });

  it("re-pack the lights only when the colour moves by more than 1/64 a channel", () => {
    expect(colorMoved([0.5, 0.5, 0.5], [0.51, 0.5, 0.5])).toBe(false);
    expect(colorMoved([0.5, 0.5, 0.5], [0.5, 0.5, 0.53])).toBe(true);
    expect(colorMoved(null, [0, 0, 0])).toBe(true);
    expect(colorMoved(null, null)).toBe(false);
  });
});
