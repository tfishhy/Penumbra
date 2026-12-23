import { expect, it } from "vitest";
import { packSlabs, type Slab } from "./slab.ts";
import { pack } from "./texture-gpu.ts";
import { TEXTURES, textureCode } from "./texture-names.ts";

it("reads a texture's name, with a size before or after it", () => {
  expect(TEXTURES.map(textureCode)).toEqual([1, 2, 3, 4, 5]);
  expect(textureCode("fine leather")).toBe(7);
  expect(textureCode("plaster coarse")).toBe(15);
  expect(["", "wood", "fine"].map(textureCode)).toEqual([0, 0, 0]);
});

it("packs it over the flag, the glow cap and the box it is in, which stay exact", () => {
  const slab: Slab = {
    x: 0,
    y: 0,
    width: 9,
    height: 9,
    radius: 0,
    z: 8,
    fixed: true,
    glowCap: 0.4,
  };
  const slabs = [{ ...slab, within: 31, nr: 31, texture: "coarse plaster" }];
  const data = packSlabs(slabs);
  expect(pack(slabs, data)).toBe(0);
  expect(pack([], data, "fine linen")).toBe(6); // the page's own
  const z = data[6] ?? 0;
  expect(Math.floor(z / 2 ** 20)).toBe(15);
  expect(Math.floor(z / 512) % 2048).toBe(1023);
  expect(Math.floor(z / 2) % 256).toBe(102);
  expect(z % 2).toBe(1);
});
