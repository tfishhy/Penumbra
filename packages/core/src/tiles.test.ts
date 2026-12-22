import { describe, expect, it } from "vitest";
import { influenceBox } from "./influence.ts";
import { sdRoundedBox } from "./sdf.ts";
import { boxesOverlap, edgeCells, tileBox, tileLightMask } from "./tiles.ts";

describe("influenceBox", () => {
  // 100x50 slab at (100..200, 100..150), z = 10.
  const slab = { cx: 150, cy: 125, halfW: 50, halfH: 25, z: 10 };

  it("without lights covers just the slab (+1 px of anti-aliasing)", () => {
    expect(influenceBox(slab, [])).toEqual({ minX: 99, minY: 99, maxX: 201, maxY: 151 });
  });

  it("directional: covers the slab, its furthest shadow and a 3σ margin", () => {
    const b = influenceBox(slab, [{ kind: "directional", stepX: 1, stepY: 1, softness: 0.5 }]);
    const margin = 3 * 5 + 1;
    expect(b).toEqual({
      minX: 100 - margin,
      minY: 100 - margin,
      maxX: 200 + 10 + margin,
      maxY: 150 + 10 + margin,
    });
  });

  it("directional: extends toward negative offsets when the light comes from the other side", () => {
    const small = { cx: 0, cy: 0, halfW: 10, halfH: 10, z: 20 };
    const b = influenceBox(small, [{ kind: "directional", stepX: -1, stepY: 0, softness: 0 }]);
    expect(b.minX).toBeCloseTo(-10 - 20 - 2.5); // σ floor 0.5 → margin 1.5 + 1
    expect(b.maxX).toBeCloseTo(10 + 2.5);
  });

  it("point: covers the shadow scaled about the light, on the far side", () => {
    // Light 100 px left of the slab's centre, 110 high: on the page the
    // shadow is scaled by 110 / (110 − 10) = 1.1 about the light.
    const b = influenceBox(slab, [{ kind: "point", lx: 50, ly: 125, height: 110, size: 0 }]);
    const s = 1.1;
    const margin = 3 * 0.5 + 1;
    expect(b.minX).toBeCloseTo(100 - margin); // the slab itself is nearer the light
    expect(b.maxX).toBeCloseTo(50 + 100 * s + 50 * s + margin);
    expect(b.maxY).toBeCloseTo(125 + 25 * s + margin);
  });

  it("point: a light below the slab adds nothing", () => {
    const b = influenceBox(slab, [{ kind: "point", lx: 0, ly: 0, height: 5, size: 50 }]);
    expect(b).toEqual(influenceBox(slab, []));
  });

  it("unions the reach of several lights", () => {
    const left = { kind: "directional", stepX: -1, stepY: 0, softness: 0 } as const;
    const right = { kind: "directional", stepX: 1, stepY: 0, softness: 0 } as const;
    const b = influenceBox(slab, [left, right]);
    expect(b.minX).toBeCloseTo(100 - 10 - 2.5);
    expect(b.maxX).toBeCloseTo(200 + 10 + 2.5);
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

describe("tileLightMask (roadmap 17.4: tiled light culling)", () => {
  const tile = { minX: 0, minY: 0, maxX: 16, maxY: 16 };
  const sun = {
    element: false,
    radius: 0,
    glare: 0,
    shape: { minX: 0, minY: 0, maxX: 0, maxY: 0 },
  };
  const near = { minX: 60, minY: 0, maxX: 100, maxY: 16 }; // 44 px right of the tile
  const backlight = (shape = near) => ({ element: true, radius: 50, glare: 0, shape });

  it("leaves out an element light whose reach misses the tile", () => {
    expect(tileLightMask(tile, [sun, backlight()], 0)).toBe(0b11); // 44 < 50: in reach
    const far = { minX: 200, minY: 0, maxX: 240, maxY: 16 };
    expect(tileLightMask(tile, [sun, backlight(far)], 0)).toBe(0b01);
  });

  it("keeps lamps (their day pool), lights at night, glare and unlimited reach", () => {
    const far = { minX: 200, minY: 0, maxX: 240, maxY: 16 };
    const lamp = { ...backlight(far), element: false };
    expect(tileLightMask(tile, [lamp], 0)).toBe(1);
    expect(tileLightMask(tile, [backlight(far)], 0.5)).toBe(1);
    expect(tileLightMask(tile, [{ ...backlight(far), glare: 0.3 }], 0)).toBe(1);
    expect(tileLightMask(tile, [{ ...backlight(far), radius: 0 }], 0)).toBe(1);
  });
});

describe("edgeCells", () => {
  // A small seeded generator, so a failure can be repeated.
  const random = (seed: number) => () => {
    seed = (seed * 1664525 + 1013904223) % 4294967296;
    return seed / 4294967296;
  };

  it("marks every quarter with a pixel that has to be shaded exactly", () => {
    const rnd = random(27);
    let marked = 0;
    let needed = 0;
    for (let n = 0; n < 400; n++) {
      const texel = [0.5, 1, 2, 4][n % 4] ?? 1; // CSS px per lighting px
      const bevel = [0, 1.5, 8][n % 3] ?? 0;
      const slab = {
        cx: rnd() * 60 * texel,
        cy: rnd() * 60 * texel,
        halfW: (1 + rnd() * 40) * texel,
        halfH: (1 + rnd() * 40) * texel,
        radius: rnd() * 30 * texel,
      };
      const cells = edgeCells(slab, tileBox(1, 1, 1 / texel, 0, 0), texel, bevel);
      const mixed = (i: number, j: number) =>
        Math.abs(
          sdRoundedBox(
            (i + 0.5) * texel - slab.cx,
            (j + 0.5) * texel - slab.cy,
            slab.halfW,
            slab.halfH,
            slab.radius,
          ),
        ) <
        texel + bevel;
      for (let q = 0; q < 4; q++) {
        // The texels its pixels interpolate: its own 8 × 8 and one around.
        const x = 16 + 8 * (q & 1);
        const y = 16 + 8 * (q >> 1);
        let edge = false;
        for (let j = -1; j <= 8; j++) for (let i = -1; i <= 8; i++) edge ||= mixed(x + i, y + j);
        const bit = ((cells >> q) & 1) === 1;
        if (edge) expect(bit, `case ${n}, quarter ${q}`).toBe(true);
        marked += +bit;
        needed += +edge;
      }
    }
    // And few that don't need it, or the composite shades for nothing.
    expect(needed).toBeGreaterThan(100);
    expect(marked / needed).toBeLessThan(1.15);
  });

  it("leaves the middle of a card and the open page unmarked", () => {
    const card = { cx: 200, cy: 200, halfW: 150, halfH: 150, radius: 12 };
    expect(edgeCells(card, tileBox(6, 6, 0.5, 0, 0), 2, 1.5)).toBe(0);
    expect(edgeCells(card, tileBox(12, 12, 0.5, 0, 0), 2, 1.5)).toBe(0);
  });
});
