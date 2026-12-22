import { expect, it } from "vitest";
import { packSlabs, type Slab } from "./slab.ts";
import { pack } from "./tilt-gpu.ts";

it("packs a round edge beside it, over the first two colours", () => {
  const slab: Slab = { x: 0, y: 0, width: 10, height: 10, radius: 0, z: 8, albedo: [1, 0.5, 0] };
  for (const [bevel, lean] of [
    [14, undefined],
    [63, [0.1, -0.2, 0.001, 0]],
  ] as const) {
    const s = lean ? { ...slab, bevel, lean: [...lean] } : { ...slab, bevel };
    const data = packSlabs([s]);
    pack([s], data);
    const k = [...data.slice(8, 10)].map((v) => Math.floor(v / 2));
    const [x = 0, y = 0] = k.map((v) => Math.floor(v / 2048));
    expect(x + 8 * y).toBe(bevel); // bevelOf in tilt.wgsl
    expect(k.map((v) => v % 2048)).toEqual(lean ? [1124, 824] : [0, 0]); // leanOf
    expect([...data.slice(8, 11)].map((v) => v % 2)).toEqual([1, 0.5, 0]);
  }
});

it("packs how a slab leans over its colour, and leaves the level ones", () => {
  const slab: Slab = { x: 0, y: 0, width: 10, height: 10, radius: 0, z: 8, albedo: [1, 0.5, 0] };
  const slabs: Slab[] = [
    slab,
    { ...slab, lean: [0.1, -0.2, 0.001, 0] },
    { ...slab, lean: [0, 0, 0.001, 1, 0.5] },
  ];
  const data = packSlabs(slabs);
  pack(slabs, data);
  const look = (i: number) => [...data.slice(i * 16 + 8, i * 16 + 11)];
  expect(look(0)).toEqual([1, 0.5, 0]);
  // leanOf and leanPoint in tilt.wgsl read them back.
  const [x = 0, y = 0, z = 0] = look(1).map((v) => Math.floor(v / 2));
  expect([(x - 1024) / 1000, (y - 1024) / 1000]).toEqual([0.1, -0.2]);
  expect(z - 1).toBe(200);
  expect(look(1).map((v) => v % 2)).toEqual([1, 0.5, 0]);
  const code = Math.floor((look(2)[2] ?? 0) / 2) - 1;
  expect(Math.floor(code / 2048)).toBe(1); // what it is on leans
  expect(((code % 2048) - 1524) / 500).toBe(0.5); // its slant
});
