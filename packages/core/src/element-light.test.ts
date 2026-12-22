import { describe, expect, it } from "vitest";
import { elementLight, elementLights } from "./element-light.ts";
import type { Slab } from "./slab.ts";

const slab: Slab = {
  x: 0,
  y: 0,
  width: 100,
  height: 60,
  radius: 0,
  z: 10,
  material: 0,
  albedo: [1, 1, 1],
  light: [1, 0, 0],
  lightBehind: true,
};
const widthOf = (s: Slab) =>
  (elementLights([s], "")?.lights[0] as { width: number } | undefined)?.width;

describe("a backlight", () => {
  it("is a panel inside the element's corners, and a rounder one behind a shape", () => {
    expect(widthOf(slab)).toBe(100);
    expect(widthOf({ ...slab, radius: 20 })).toBe(60);
    expect(widthOf({ ...slab, mask: 0 })).toBe(52);
  });
  it("is made again when the corners change or the shape arrives", () => {
    const { key } = elementLights([slab], "") ?? { key: "" };
    expect(elementLights([slab], key)).toBeNull();
    expect(elementLights([{ ...slab, radius: 20 }], key)).not.toBeNull();
    expect(elementLights([{ ...slab, mask: 0 }], key)).not.toBeNull();
  });
});

it("a shape shines from around its middle, with shadows as soft as from all of it", () => {
  const box = { x: 100, y: 100, width: 110, height: 110, radius: 0, z: 8 };
  const heart = elementLight({ ...box, light: [1, 1, 1], mask: 0 });
  const card = elementLight({ ...box, light: [1, 1, 1] });
  expect(card.width).toBe(110);
  expect(heart.width).toBeLessThan(30);
  expect([heart.x, heart.y]).toEqual([card.x, card.y]);
  expect(heart.size).toBe((card.width + card.depth) / 4); // a panel's own, when it is 0
  // As far from its edge as before.
  expect(heart.radius - card.radius).toBeCloseTo((card.width - heart.width) / 2);
});

it("a shape that is drawn after its element was read makes its light anew", () => {
  const word: Slab = { ...slab, light: [1, 1, 1] };
  const before = elementLights([word], "");
  expect(elementLights([word], before?.key ?? "")).toBeNull();
  expect(elementLights([{ ...word, mask: 2 }], before?.key ?? "")).not.toBeNull();
});
