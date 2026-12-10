import { describe, expect, it } from "vitest";
import { AUTO_WINDOW, createAutoQuality, lightingScale, lightingSize } from "./quality.ts";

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

  describe("auto", () => {
    const feed = (auto: ReturnType<typeof createAutoQuality>, ms: number, frames = AUTO_WINDOW) => {
      let last = null;
      for (let i = 0; i < frames; i++) last = auto.sample(ms) ?? last;
      return last;
    };

    it("starts at medium and waits for a full window", () => {
      const auto = createAutoQuality();
      expect(auto.level).toBe("medium");
      expect(feed(auto, 50, AUTO_WINDOW - 1)).toBeNull();
      expect(auto.level).toBe("medium");
      expect(auto.sample(50)).toBe("low");
    });

    it("steps up when well under budget, and stays inside the hysteresis band", () => {
      const auto = createAutoQuality(4);
      expect(feed(auto, 0.5)).toBe("high");
      expect(feed(auto, 0.5)).toBeNull(); // already at the top
      const mid = createAutoQuality(4);
      expect(feed(mid, 2)).toBeNull(); // 2 ms: neither over budget nor under 1 ms
      expect(mid.level).toBe("medium");
    });

    it("uses the median, so a few slow frames don't move it", () => {
      const auto = createAutoQuality(4);
      for (let i = 0; i < 4; i++) auto.sample(40);
      for (let i = 0; i < AUTO_WINDOW - 4; i++) auto.sample(2);
      expect(auto.level).toBe("medium");
    });

    it("stops oscillating: a level left twice is never chosen again", () => {
      const auto = createAutoQuality(4);
      feed(auto, 0.5); // → high
      feed(auto, 6); // → medium (1st drop from high)
      feed(auto, 0.5); // → high
      feed(auto, 6); // → medium (2nd drop: high is now off limits)
      expect(auto.level).toBe("medium");
      expect(feed(auto, 0.1)).toBeNull();
      expect(auto.level).toBe("medium");
    });

    it("ignores bad samples", () => {
      const auto = createAutoQuality();
      for (let i = 0; i < AUTO_WINDOW * 2; i++) auto.sample(Number.NaN);
      expect(auto.level).toBe("medium");
    });
  });
});
