import { describe, expect, it } from "vitest";
import { bevelNormal, compose, fresnelAtNight, over } from "./highlight.ts";
import { sdgRoundedBox, sdRoundedBox } from "./sdf.ts";

describe("sdgRoundedBox", () => {
  const box = [50, 20, 8] as const; // halfW, halfH, radius

  it("returns the same distance as sdRoundedBox", () => {
    for (const [x, y] of [
      [0, 0],
      [60, 0],
      [0, -30],
      [55, 25],
      [-49, 19],
      [10, -5],
    ] as const) {
      expect(sdgRoundedBox(x, y, ...box)[0]).toBeCloseTo(sdRoundedBox(x, y, ...box));
    }
  });

  it("has a unit gradient that matches finite differences of the distance", () => {
    const h = 1e-4;
    for (const [x, y] of [
      [60, 3],
      [-55, -24],
      [3, 25],
      [-20, -10],
      [45, 18],
    ] as const) {
      const [, gx, gy] = sdgRoundedBox(x, y, ...box);
      expect(Math.hypot(gx, gy)).toBeCloseTo(1);
      const dx = (sdRoundedBox(x + h, y, ...box) - sdRoundedBox(x - h, y, ...box)) / (2 * h);
      const dy = (sdRoundedBox(x, y + h, ...box) - sdRoundedBox(x, y - h, ...box)) / (2 * h);
      expect(gx).toBeCloseTo(dx, 3);
      expect(gy).toBeCloseTo(dy, 3);
    }
  });

  it("points outward through the nearest side from inside", () => {
    expect(sdgRoundedBox(0, -19, ...box).slice(1)).toEqual([0, -1]); // near the top
    expect(sdgRoundedBox(48, 0, ...box).slice(1)).toEqual([1, 0]); // near the right
  });
});

describe("bevelNormal", () => {
  it("is vertical-up on the flat top and beyond the bevel", () => {
    expect(bevelNormal(5, 1.5, 1, 0).normal).toEqual([0, 0, 1]);
    expect(bevelNormal(1, 0, 1, 0).normal).toEqual([0, 0, 1]);
  });

  it("tilts fully outward at the edge and is always unit length", () => {
    expect(bevelNormal(0, 2, 0, -1)).toEqual({ normal: [0, -1, 0], steepness: 1 });
    for (const t of [0.2, 0.75, 1.3]) {
      const [x, y, z] = bevelNormal(t, 1.5, 0.6, 0.8).normal;
      expect(Math.hypot(x, y, z)).toBeCloseTo(1);
    }
  });

  it("follows the quarter-circle profile: sin θ = 1 − t/bevel", () => {
    const { normal, steepness } = bevelNormal(0.5, 2, 1, 0);
    expect(steepness).toBeCloseTo(0.75);
    expect(normal[0]).toBeCloseTo(0.75);
  });
});

describe("compose", () => {
  const page: [number, number, number] = [0.2, 0.5, 0.9];

  it("with no highlight is a pure multiply by k", () => {
    const out = over(compose(0.6, [0, 0, 0]), page);
    for (const [i, c] of page.entries()) expect(out[i]).toBeCloseTo(c * 0.6);
  });

  it("with white light is exactly multiply-then-screen", () => {
    const k = 0.7;
    const L = 0.3;
    const out = over(compose(k, [L, L, L]), page);
    for (const [i, c] of page.entries()) expect(out[i]).toBeCloseTo(L + c * k * (1 - L));
  });

  it("with tinted light stays within 0..1 and premultiplied (rgb <= a)", () => {
    const px = compose(0.5, [0.4, 0.1, 0]);
    expect(Math.max(px[0], px[1], px[2])).toBeLessThanOrEqual(px[3]);
    const out = over(px, [1, 1, 1]);
    for (const c of out) expect(c).toBeLessThanOrEqual(1 + 1e-9);
    // Error vs. exact screen on the weakest channel: page·k·(max L − L).
    const exactBlue = 0 + 1 * 0.5 * (1 - 0);
    expect(exactBlue - (out[2] ?? 0)).toBeCloseTo(1 * 0.5 * (0.4 - 0));
  });
});

describe("fresnelAtNight (roadmap 16.3)", () => {
  it("keeps the rim by day, drops it in the dark, keeps it in a lamp's pool", () => {
    expect(fresnelAtNight(0, 0)).toBe(1);
    expect(fresnelAtNight(1, 0)).toBe(0);
    expect(fresnelAtNight(1, 2)).toBeGreaterThan(0.98);
    expect(fresnelAtNight(0.6, 0)).toBeCloseTo(0.4, 9);
  });
});
