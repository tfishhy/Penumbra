import { expect, test } from "vitest";
import type { Slab } from "./slab.ts";
import { liftOver } from "./top-layer.ts";

const slab = (x: number, y: number, width: number, height: number, z: number, fixed = false) =>
  ({ x, y, width, height, z, radius: 0, fixed }) as Slab;
const rect = (left: number, top: number, width: number, height: number) => ({
  left,
  top,
  width,
  height,
});
const heights = (slabs: readonly Slab[]) => slabs.map((s) => s.z);

test("a dialog and what is on it go over the tallest thing it covers", () => {
  const slabs = [
    slab(100, 1100, 50, 50, 60), // under it, once scrolled
    slab(900, 1100, 50, 50, 200), // beside it
    slab(80, 80, 200, 200, 30, true),
    slab(100, 100, 40, 20, 38, true),
  ];
  const parts = [rect(80, 80, 200, 200), rect(100, 100, 40, 20)];
  expect(heights(liftOver(slabs, [parts], { x: 0, y: 1000 }))).toEqual([60, 200, 72, 80]);
});

test("one that is high enough already stays as it is", () => {
  const slabs = [slab(0, 0, 50, 50, 10), slab(0, 0, 200, 200, 30, true)];
  expect(liftOver(slabs, [[rect(0, 0, 200, 200)]], { x: 0, y: 0 })).toEqual(slabs);
});

test("a popover goes over the lifted dialog, and doesn't lift it", () => {
  const slabs = [
    slab(0, 0, 50, 50, 60),
    slab(0, 0, 200, 200, 30, true),
    slab(20, 20, 60, 40, 8, true),
  ];
  const dialog = [rect(0, 0, 200, 200), rect(20, 20, 60, 40)];
  const tip = [rect(20, 20, 60, 40)];
  expect(heights(liftOver(slabs, [dialog, tip], { x: 0, y: 0 }))).toEqual([60, 72, 84]);
});

test("what a list in a dialog cuts goes up with it, and the list's own box doesn't count", () => {
  const cut = {
    ...slab(20, 180, 60, 20, 38, true),
    whole: { x: 20, y: 180, width: 60, height: 60 },
  };
  const list = { ...slab(10, 10, 180, 190, 0, true), opacity: 0 };
  const slabs = [slab(0, 0, 50, 50, 60), slab(0, 0, 200, 200, 30, true), list, cut];
  const parts = [rect(0, 0, 200, 200), rect(20, 180, 60, 60), rect(10, 10, 180, 190)];
  expect(heights(liftOver(slabs, [parts], { x: 0, y: 0 }))).toEqual([60, 72, 0, 80]);
});
