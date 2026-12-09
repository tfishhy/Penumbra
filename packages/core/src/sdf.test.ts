import { describe, expect, it } from "vitest";
import { sdRoundedBox } from "./sdf.ts";

describe("sdRoundedBox", () => {
  // A 200x100 box (half-extents 100x50) with 20px corners.
  const sd = (x: number, y: number) => sdRoundedBox(x, y, 100, 50, 20);

  it("is minus the distance to the nearest edge at the centre", () => {
    expect(sd(0, 0)).toBeCloseTo(-50);
  });

  it("is zero on the straight edges", () => {
    expect(sd(100, 0)).toBeCloseTo(0);
    expect(sd(0, -50)).toBeCloseTo(0);
  });

  it("is the plain axis distance outside a straight edge", () => {
    expect(sd(130, 0)).toBeCloseTo(30);
    expect(sd(0, 60)).toBeCloseTo(10);
  });

  it("follows the rounded corner, not the sharp one", () => {
    // The sharp corner (100, 50) is outside a rounded box: the arc is centred
    // at (80, 30) with radius 20, so the corner lies sqrt(20²+20²) - 20 away.
    expect(sd(100, 50)).toBeCloseTo(Math.SQRT2 * 20 - 20);
    // A point on the arc at 45° is exactly on the edge.
    const a = Math.SQRT1_2 * 20;
    expect(sd(80 + a, 30 + a)).toBeCloseTo(0);
  });

  it("is symmetric in all four quadrants", () => {
    expect(sd(-70, -40)).toBeCloseTo(sd(70, 40));
    expect(sd(-70, 40)).toBeCloseTo(sd(70, -40));
  });

  it("clamps an oversized radius to a pill shape", () => {
    // Radius 999 on a 100x50 half-box becomes 50: the ends are semicircles.
    expect(sdRoundedBox(150, 0, 100, 50, 999)).toBeCloseTo(50);
    expect(sdRoundedBox(0, 0, 100, 50, 999)).toBeCloseTo(-50);
  });

  it("degenerates to a sharp box with radius 0", () => {
    expect(sdRoundedBox(103, 54, 100, 50, 0)).toBeCloseTo(5);
  });
});
