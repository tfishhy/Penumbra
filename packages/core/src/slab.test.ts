import { describe, expect, it } from "vitest";
import { packSlabs, SLAB_FLOATS } from "./slab.ts";

describe("packSlabs", () => {
  it("converts top-left rects to centre + half-size", () => {
    const data = packSlabs([{ x: 10, y: 20, width: 100, height: 40, radius: 8, z: 6 }]);
    expect(Array.from(data)).toEqual([60, 40, 50, 20, 8, 6, 0, 0]);
  });

  it("clamps the radius to a pill", () => {
    const data = packSlabs([{ x: 0, y: 0, width: 80, height: 24, radius: 999, z: 1 }]);
    expect(data[4]).toBe(12);
  });

  it("packs several slabs back to back and reuses a big-enough buffer", () => {
    const slab = { x: 0, y: 0, width: 2, height: 2, radius: 0, z: 1 };
    const out = new Float32Array(SLAB_FLOATS * 4);
    const data = packSlabs([slab, { ...slab, z: 9 }], out);
    expect(data).toBe(out);
    expect(data[SLAB_FLOATS + 5]).toBe(9);
  });
});
