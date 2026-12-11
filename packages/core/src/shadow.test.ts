import { describe, expect, it } from "vitest";
import { combineShadows, erf, lampPool, POOL_SHARE, poolDim, roundedBoxShadow } from "./shadow.ts";

describe("erf", () => {
  it("matches known values within the approximation's error", () => {
    expect(erf(0)).toBeCloseTo(0, 6);
    expect(erf(0.5)).toBeCloseTo(0.5205, 3);
    expect(erf(1)).toBeCloseTo(0.8427, 3);
    expect(erf(-1)).toBeCloseTo(-0.8427, 3);
    expect(erf(4)).toBeCloseTo(1, 3);
  });
});

describe("roundedBoxShadow", () => {
  // A 200x100 box with 16px corners, blurred with sigma 8.
  const cov = (x: number, y: number) => roundedBoxShadow(x, y, 100, 50, 16, 8);

  it("is fully dark deep inside and zero far outside", () => {
    expect(cov(0, 0)).toBeCloseTo(1, 2);
    expect(cov(200, 0)).toBeCloseTo(0, 4);
    expect(cov(0, 150)).toBeCloseTo(0, 4);
  });

  it("is half dark exactly on a straight edge (a symmetric blur splits it 50/50)", () => {
    expect(cov(100, 0)).toBeCloseTo(0.5, 2);
    expect(cov(0, 50)).toBeCloseTo(0.5, 2);
  });

  it("fades monotonically across the edge", () => {
    let prev = 1.01;
    for (let x = 60; x <= 140; x += 4) {
      const c = cov(x, 0);
      expect(c).toBeLessThan(prev);
      prev = c;
    }
  });

  it("a wider blur gives a wider penumbra", () => {
    // Coverage 4px outside the edge: more light leaks out with a bigger sigma.
    expect(roundedBoxShadow(104, 0, 100, 50, 16, 16)).toBeGreaterThan(cov(104, 0));
  });

  it("rounded corners let light in compared with sharp ones", () => {
    const sharp = roundedBoxShadow(96, 46, 100, 50, 0, 2);
    const round = roundedBoxShadow(96, 46, 100, 50, 30, 2);
    expect(round).toBeLessThan(sharp);
  });

  it("a small slab with a big blur never reaches full darkness", () => {
    // 20x20 slab, sigma 20: the physical "high badge casts a faint shadow" effect.
    expect(roundedBoxShadow(0, 0, 10, 10, 4, 20)).toBeLessThan(0.25);
  });
});

describe("combineShadows", () => {
  it("matches a lone light's strength exactly", () => {
    expect(combineShadows([{ strength: 0.4, visibility: 0 }])).toBeCloseTo(0.6);
    expect(combineShadows([{ strength: 0.4, visibility: 0.5 }])).toBeCloseTo(0.8);
  });

  it("lets a second light fill the first one's shadow", () => {
    const alone = combineShadows([{ strength: 0.4, visibility: 0 }]);
    const filled = combineShadows([
      { strength: 0.4, visibility: 0 },
      { strength: 0.4, visibility: 1 },
    ]);
    expect(filled).toBeGreaterThan(alone);
    expect(filled).toBeCloseTo(1 - 2 / 3 / (1 + 4 / 3)); // 0.714
  });

  it("never reaches black, however many lights are blocked", () => {
    const blocked = Array.from({ length: 8 }, () => ({ strength: 0.4, visibility: 0 }));
    // 1 / (1 + 8 · 2/3) = 0.158, where multiplying would give 0.6^8 = 0.017.
    expect(combineShadows(blocked)).toBeCloseTo(1 / (1 + 16 / 3));
    expect(combineShadows([{ strength: 1, visibility: 0 }])).toBeCloseTo(0.05);
  });
});

describe("lampPool and poolDim (a lamp's pool by day)", () => {
  it("is 1 under the lamp and falls with the cosine-weighted inverse square", () => {
    expect(lampPool(0, 220)).toBe(1);
    expect(lampPool(220, 220)).toBeCloseTo(2 ** -1.5, 6); // q = 2
    expect(lampPool(440, 220)).toBeCloseTo(5 ** -1.5, 6); // ≈ 0.09
    // A higher lamp throws a wider pool.
    expect(lampPool(300, 400)).toBeGreaterThan(lampPool(300, 200));
  });

  it("keeps the page's colour under the lamp and dims it by POOL_SHARE far away", () => {
    expect(poolDim([{ intensity: 1, pool: 1, visibility: 1 }])).toBe(1);
    expect(poolDim([{ intensity: 1, pool: 0, visibility: 1 }])).toBeCloseTo(1 - POOL_SHARE, 9);
    // In its shadow the lamp's share is missing even in the pool.
    expect(poolDim([{ intensity: 1, pool: 1, visibility: 0 }])).toBeCloseTo(1 - POOL_SHARE, 9);
    // Over-driven lamps don't dim more; no lamps, no dim.
    expect(poolDim([{ intensity: 3, pool: 0, visibility: 1 }])).toBeCloseTo(1 - POOL_SHARE, 9);
    expect(poolDim([])).toBe(1);
  });
});

describe("poolDim with several lamps", () => {
  it("shares one POOL_SHARE: three lamps far away dim as much as one", () => {
    const far = { intensity: 1, pool: 0, visibility: 1 };
    expect(poolDim([far, far, far])).toBeCloseTo(1 - POOL_SHARE, 9);
    const lit = { intensity: 1, pool: 1, visibility: 1 };
    expect(poolDim([lit, lit, lit])).toBe(1);
    // In one of three lamps' shadows: a third of the share is missing.
    expect(poolDim([lit, lit, { ...lit, visibility: 0 }])).toBeCloseTo(1 - POOL_SHARE / 3, 9);
  });
});
