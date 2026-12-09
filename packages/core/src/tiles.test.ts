import { describe, expect, it } from "vitest";
import { boxesOverlap, influenceBox, tileBox } from "./tiles.ts";

describe("influenceBox", () => {
  it("covers the slab, its furthest shadow and a 3σ margin", () => {
    // 100x50 slab at (100..200, 100..150), z = 10, shadows step (+1, +1) per px.
    const b = influenceBox(150, 125, 50, 25, 10, 1, 1, 0.5);
    const margin = 3 * 5 + 1;
    expect(b).toEqual({
      minX: 100 - margin,
      minY: 100 - margin,
      maxX: 200 + 10 + margin,
      maxY: 150 + 10 + margin,
    });
  });

  it("extends toward negative offsets when the light comes from the other side", () => {
    const b = influenceBox(0, 0, 10, 10, 20, -1, 0, 0);
    expect(b.minX).toBeCloseTo(-10 - 20 - 2.5); // σ floor 0.5 → margin 1.5 + 1
    expect(b.maxX).toBeCloseTo(10 + 2.5);
  });
});

describe("tileBox", () => {
  it("maps tile indices to document space, honouring scroll and pixel ratio", () => {
    // 2 lighting px per CSS px: a 16px tile spans 8 CSS px.
    expect(tileBox(3, 1, 2, 0, 100)).toEqual({ minX: 24, minY: 108, maxX: 32, maxY: 116 });
  });
});

describe("boxesOverlap", () => {
  const a = { minX: 0, minY: 0, maxX: 10, maxY: 10 };
  it("detects overlap and touching edges", () => {
    expect(boxesOverlap(a, { minX: 5, minY: 5, maxX: 20, maxY: 20 })).toBe(true);
    expect(boxesOverlap(a, { minX: 10, minY: 0, maxX: 20, maxY: 10 })).toBe(true);
  });
  it("rejects separated boxes", () => {
    expect(boxesOverlap(a, { minX: 11, minY: 0, maxX: 20, maxY: 10 })).toBe(false);
    expect(boxesOverlap(a, { minX: 0, minY: -20, maxX: 10, maxY: -1 })).toBe(false);
  });
});
