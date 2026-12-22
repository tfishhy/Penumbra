import { expect, it } from "vitest";
import { packSlabs, type Slab } from "./slab.ts";
import { curlCode, pack } from "./tilt-gpu.ts";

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

it("reads which corners are up, and how far", () => {
  const of = (curl: string) => {
    const code = curlCode(curl) - 4096;
    return [code % 64, Math.floor(code / 64)];
  };
  expect(of("12")).toEqual([12, 15]);
  expect(of("16 bottom right")).toEqual([16, 4]); // a bit each, clockwise from the top left
  expect(of("16px left")).toEqual([16, 9]);
  expect(of("99 top bottom")).toEqual([63, 15]); // no such corner: all of them
  expect(curlCode("none")).toBe(0);
});
