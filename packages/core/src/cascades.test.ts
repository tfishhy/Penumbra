import { describe, expect, it } from "vitest";
import {
  bounceSpacing,
  cascade,
  cascadeCount,
  gridSize,
  rayAngle,
  upperProbes,
} from "./cascades.ts";

describe("cascade layout", () => {
  it("intervals join end to end, doubling each time", () => {
    for (let i = 0; i < 8; i++) {
      const c = cascade(i, 640, 360);
      expect(c.end - c.start).toBe(2 ** i);
      if (i > 0) expect(c.start).toBe(cascade(i - 1, 640, 360).end);
    }
    expect(cascade(0, 640, 360).start).toBe(0);
  });

  it("every cascade costs about 4 samples per grid texel", () => {
    const [w, h] = [640, 360];
    for (let i = 0; i < 8; i++) {
      const c = cascade(i, w, h);
      const samples = c.rays * (c.end - c.start); // one sample per texel stepped
      expect(samples / (w * h)).toBeGreaterThanOrEqual(4);
      expect(samples / (w * h)).toBeLessThan(4 * 1.6); // rounding up at the grid edge
    }
  });

  it("doubles spacing and directions together (penumbra condition)", () => {
    const a = cascade(2, 100, 100);
    const b = cascade(3, 100, 100);
    expect(b.spacing).toBe(2 * a.spacing);
    expect(b.directions).toBe(2 * a.directions);
    // The gap between neighbouring rays at the interval's far end stays
    // about one texel (arc = distance × angular step), at every cascade.
    for (const c of [a, b, cascade(7, 100, 100)]) {
      const gap = c.end * ((2 * Math.PI) / c.directions);
      expect(gap).toBeGreaterThan(1);
      expect(gap).toBeLessThan(3.2);
    }
  });

  it("enough cascades to reach the glow's range", () => {
    expect(cascadeCount(512, 4)).toBe(8); // ends at 255 texels = 1020 px ≥ 512
    expect(cascade(7, 1, 1).end * 4).toBeGreaterThanOrEqual(512);
    expect(cascade(6, 1, 1).end * 4).toBeLessThan(512);
    expect(cascadeCount(0, 4)).toBe(1);
  });

  it("quality sets the grid spacing; the grid covers the viewport", () => {
    expect([1, 0.5, 0.25].map(bounceSpacing)).toEqual([2, 4, 8]);
    expect(gridSize(1280, 721, 4)).toEqual([320, 181]);
  });

  it("ray angles are centred in their arcs", () => {
    expect(rayAngle(0, 4)).toBeCloseTo(Math.PI / 4);
    expect(rayAngle(3, 4)).toBeCloseTo((7 * Math.PI) / 4);
  });
});

describe("upperProbes", () => {
  const upper = { spacing: 4, probesX: 10, probesY: 10 };

  it("weights sum to 1 and interpolate positions exactly", () => {
    const n = upperProbes(9, 7, upper);
    expect(n.reduce((s, p) => s + p.w, 0)).toBeCloseTo(1);
    // Weighted probe centres reproduce the point.
    const cx = n.reduce((s, p) => s + p.w * (p.x + 0.5) * upper.spacing, 0);
    const cy = n.reduce((s, p) => s + p.w * (p.y + 0.5) * upper.spacing, 0);
    expect(cx).toBeCloseTo(9);
    expect(cy).toBeCloseTo(7);
  });

  it("lands on a single probe at its centre", () => {
    const n = upperProbes(6, 6, upper); // probe 1's centre is (1.5)·4 = 6
    expect(n.find((p) => p.w > 0.999)).toMatchObject({ x: 1, y: 1 });
  });

  it("clamps at the grid edge", () => {
    for (const p of upperProbes(0.5, 39.5, upper)) {
      expect(p.x).toBeGreaterThanOrEqual(0);
      expect(p.y).toBeLessThanOrEqual(9);
    }
  });
});
