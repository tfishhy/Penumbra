import { describe, expect, it } from "vitest";
import { MASK_SLOTS, maskCode, SHAPE_ONLY } from "./mask.ts";
import { MATERIAL_NAMES } from "./material.ts";
import {
  changedRange,
  isGlass,
  isTintedGlass,
  needsFrame,
  opacityOf,
  packSlabs,
  SLAB_FLOATS,
} from "./slab.ts";

describe("packSlabs", () => {
  it("converts top-left rects to centre + half-size", () => {
    const data = packSlabs([{ x: 10, y: 20, width: 100, height: 40, radius: 8, z: 6 }]);
    // Default material 0 (matte, opaque), default albedo white.
    // Unrotated: (cos, sin) = (1, 0). Corners: 8 px each, packed two per
    // float in half-pixel steps: 16 + 4096 × 16.
    const corners = 16 + 4096 * 16;
    expect(Array.from(data)).toEqual([
      60,
      40,
      50,
      20,
      8,
      6,
      510, // not fixed (0) + 2 × 255: no glow cap
      1,
      1,
      1,
      1,
      0,
      1,
      0,
      corners,
      corners,
    ]);
  });

  it("packs per-corner radii, made to fit as CSS does", () => {
    const data = packSlabs([
      { x: 0, y: 0, width: 100, height: 40, radius: 4, z: 1, radii: [4, 15.5, 99, 0] },
    ]);
    // TR and BR are 114.5 px on a side of 40, so all are 2.86 times smaller:
    // 1.4, 5.4 and 34.6, in steps of half a px.
    expect(data[14]).toBe(3 + 4096 * 11);
    expect(data[15]).toBe(69);
  });

  it("packs the rotation as its cosine and sine", () => {
    const data = packSlabs([
      { x: 0, y: 0, width: 10, height: 10, radius: 0, z: 1, rotation: Math.PI / 6 },
    ]);
    expect(data[12]).toBeCloseTo(Math.sqrt(3) / 2);
    expect(data[13]).toBeCloseTo(0.5);
  });

  it("packs an alpha mask's slot with the rotation's cosine", () => {
    const data = packSlabs([{ x: 0, y: 0, width: 10, height: 10, radius: 0, z: 1, mask: 2 }]);
    // cos 0 = 1, plus 4 × (slot + 1): the shader rounds f/4 to find the slot.
    expect(data[12]).toBeCloseTo(1 + 4 * 3);
    expect(data[13]).toBeCloseTo(0);
    expect(needsFrame({ x: 0, y: 0, width: 1, height: 1, radius: 0, z: 1, mask: 0 })).toBe(true);
  });

  it("keeps a shape that was asked for below the page until the shaders know shapes", () => {
    const card = { x: 0, y: 0, width: 10, height: 10, radius: 0, z: 8 };
    // slabFrameAt adds 4096 × floor((mask + 1) / 129); slabAt knows no shapes.
    const lifted = (mask = -1) => {
      const z = packSlabs([mask < 0 ? card : { ...card, mask }])[5] as number;
      return [z, z + 4096 * Math.floor((mask + 1) / 129)];
    };
    expect(lifted()).toEqual([8, 8]);
    expect(lifted(maskCode(MASK_SLOTS - 1, 4))).toEqual([8, 8]); // cut by CSS
    expect(lifted(SHAPE_ONLY)).toEqual([8 - 4096, 8]);
    expect(lifted(SHAPE_ONLY + maskCode(MASK_SLOTS - 1, 4))).toEqual([8 - 4096, 8]);
  });

  it("packs albedo and material index, and the material's opacity with the geometry", () => {
    const data = packSlabs([
      { x: 0, y: 0, width: 2, height: 2, radius: 0, z: 1, material: 3, albedo: [0.5, 0.25, 1] },
    ]);
    // Material 3 is glass: transmission 0.65, so it blocks 35% of the light.
    expect(data[7]).toBeCloseTo(0.35);
    expect(Array.from(data.slice(8, 12))).toEqual([0.5, 0.25, 1, 3]);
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

describe("fixed flag", () => {
  it("is packed into the third param", () => {
    const slab = { x: 0, y: 0, width: 2, height: 2, radius: 0, z: 1 };
    // fixed + 2 × the glow cap in 255ths (255: no cap).
    expect(packSlabs([slab])[6]).toBe(510);
    expect(packSlabs([{ ...slab, fixed: true }])[6]).toBe(511);
    expect(packSlabs([{ ...slab, glowCap: 0.2 }])[6]).toBe(2 * 51);
    expect(packSlabs([{ ...slab, fixed: true, glowCap: 0.2 }])[6]).toBe(2 * 51 + 1);
    // And over both, the box that clips it, and its own number if it is one.
    expect(packSlabs([{ ...slab, fixed: true, glowCap: 0.2, within: 7, nr: 3 }])[6]).toBe(
      512 * (7 + 32 * 3) + 2 * 51 + 1,
    );
  });
});

describe("changedRange", () => {
  const slab = (z: number) => ({ x: 0, y: 0, width: 10, height: 10, radius: 0, z });
  const pack = (...zs: number[]) => packSlabs(zs.map(slab));

  it("is null when nothing changed", () => {
    expect(changedRange(pack(1, 2, 3), 3, pack(1, 2, 3), 3)).toBeNull();
  });

  it("spans from the first to the last changed slab", () => {
    expect(changedRange(pack(1, 2, 3, 4), 4, pack(1, 9, 3, 9), 4)).toEqual([1, 4]);
    expect(changedRange(pack(1, 2, 3), 3, pack(1, 2, 7), 3)).toEqual([2, 3]);
  });

  it("treats appended slabs as changed and ignores removed ones", () => {
    expect(changedRange(pack(1, 2), 2, pack(1, 2, 3), 3)).toEqual([2, 3]);
    expect(changedRange(pack(1, 2, 3), 3, pack(1, 2), 2)).toBeNull();
  });
});

describe("isTintedGlass", () => {
  const glass = MATERIAL_NAMES.indexOf("glass");
  const rect = { x: 0, y: 0, width: 10, height: 10, radius: 0, z: 4 };
  it("is true for coloured glass only", () => {
    expect(isTintedGlass({ ...rect, material: glass, albedo: [1, 0.3, 0.3] })).toBe(true);
    // Grey or near-white glass: no tint (only the hue counts, not brightness).
    expect(isTintedGlass({ ...rect, material: glass, albedo: [0.11, 0.11, 0.12] })).toBe(false);
    expect(isTintedGlass({ ...rect, material: glass, albedo: [1, 1, 1] })).toBe(false);
    expect(isTintedGlass({ ...rect, material: glass })).toBe(false);
    // Opaque materials never tint, whatever their colour.
    expect(isTintedGlass({ ...rect, material: 0, albedo: [1, 0, 0] })).toBe(false);
    // Emitters cast no shadow at all, so they never filter light.
    const emissive = MATERIAL_NAMES.indexOf("emissive");
    expect(isTintedGlass({ ...rect, material: emissive, albedo: [1, 0.5, 0.1] })).toBe(false);
  });
});

describe("per-element material knobs", () => {
  const box = { x: 0, y: 0, width: 10, height: 10, radius: 0, z: 8 };
  it("data-transmission lightens a slab's shadow and makes it glass", () => {
    expect(opacityOf(box)).toBe(1);
    const through = { ...box, knobs: { transmission: 0.6 } };
    expect(opacityOf(through)).toBeCloseTo(0.4);
    expect(isGlass(through)).toBe(true);
    expect(packSlabs([through])[7]).toBeCloseTo(0.4);
  });
  it("an emitter casts no shadow whatever its knobs", () => {
    const emissive = MATERIAL_NAMES.indexOf("emissive");
    expect(opacityOf({ ...box, material: emissive, knobs: { transmission: 0.2 } })).toBe(0);
  });
  it("packs the knobs into the material slot", () => {
    const data = packSlabs([{ ...box, material: 2, knobs: { roughness: 0.5 } }]);
    expect((data[11] ?? 0) % 16).toBe(2);
    expect(data[11]).toBeGreaterThan(16);
  });
});
