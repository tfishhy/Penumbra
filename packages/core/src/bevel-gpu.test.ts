import { expect, it } from "vitest";
import { pack } from "./bevel-gpu.ts";
import { packSlabs, type Slab } from "./slab.ts";
import { pack as packLean } from "./tilt-gpu.ts";

it("packs a round edge beside it, over the first two colours", () => {
  const slab: Slab = { x: 0, y: 0, width: 10, height: 10, radius: 0, z: 8, albedo: [1, 0.5, 0] };
  for (const [bevel, lean] of [
    [14, undefined],
    [63, [0.1, -0.2, 0.001, 0]],
  ] as const) {
    const s = lean ? { ...slab, bevel, lean: [...lean] } : { ...slab, bevel };
    const data = packSlabs([s]);
    packLean([s], data);
    pack([s], data);
    const k = [...data.slice(8, 10)].map((v) => Math.floor(v / 2));
    const [x = 0, y = 0] = k.map((v) => Math.floor(v / 2048));
    expect(x + 8 * y).toBe(bevel); // bevelOf in bevel.wgsl
    expect(k.map((v) => v % 2048)).toEqual(lean ? [1124, 824] : [0, 0]); // leanOf
    expect([...data.slice(8, 11)].map((v) => v % 2)).toEqual([1, 0.5, 0]);
  }
});
