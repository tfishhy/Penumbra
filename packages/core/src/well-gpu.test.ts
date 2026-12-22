import { expect, it } from "vitest";
import { roundedBoxShadow } from "./shadow.ts";
import { packSlabs, type Slab } from "./slab.ts";
import { pack } from "./well-gpu.ts";

it("packs how deep a hole is over its opacity, and how much of it there is to see", () => {
  const slab: Slab = { x: 0, y: 0, width: 10, height: 10, radius: 0, z: 2 };
  const slabs: Slab[] = [
    slab,
    { ...slab, sunk: 6 },
    { ...slab, sunk: 2.5, opacity: 0.5 },
    { ...slab, sunk: 0 },
  ];
  const data = packSlabs(slabs);
  pack(slabs, data);
  const w = (i: number) => data[i * 16 + 7] ?? 0;
  expect([w(0), w(3)]).toEqual([1, 1]); // slabs like any
  // wellDepth in well.wgsl, and what asOpening makes its opacity.
  expect(Math.floor(-w(1)) / 64).toBe(6);
  expect((-w(1) % 1) / 0.98).toBeCloseTo(1, 2);
  expect(Math.floor(-w(2)) / 64).toBe(2.5);
  expect((-w(2) % 1) / 0.98).toBeCloseTo(0.5, 2);
});

it("lights a hole's floor where rays to the light leave through its opening", () => {
  // 80 × 40 px, 10 deep; a sun whose shadows go 12 px right and 5 down for
  // that depth. What the opening would shade as a slab is what is lit.
  const [dx, dy] = [12, 5];
  for (const [x, y] of [
    [-34, 0], // under the left wall
    [-20, 0],
    [0, -18], // under the upper one
    [0, -10],
    [36, 16], // the far corner
  ] as const) {
    const open = Math.abs(x - dx) < 40 && Math.abs(y - dy) < 20;
    expect(roundedBoxShadow(x - dx, y - dy, 40, 20, 0, 0.5)).toBeCloseTo(open ? 1 : 0, 1);
  }
  // Under the sky, blurred in place: half at a wall, a quarter in a corner.
  expect(roundedBoxShadow(-40, 0, 40, 20, 0, 4)).toBeCloseTo(0.5, 1);
  expect(roundedBoxShadow(-40, -20, 40, 20, 0, 4)).toBeCloseTo(0.25, 1);
});
