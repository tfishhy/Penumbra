import { describe, expect, it } from "vitest";
import { elementLights } from "./element-light.ts";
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
