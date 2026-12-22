import { expect, test } from "vitest";
import { type LightInput, resolveLight } from "./light.ts";
import { pickLights } from "./pick-lights.ts";

const view = { x: 0, y: 0, width: 1000, height: 600 };
const lamp = (y: number, more: object = {}) =>
  resolveLight({ type: "point", x: 500, y, radius: 300, ...more } as LightInput);
const sky = resolveLight({ type: "ambient" });

test("the lamps whose light reaches the screen, in their order", () => {
  const lamps = Array.from({ length: 20 }, (_, i) => lamp(i * 700));
  const at = (y: number) => {
    const { lights, missed } = pickLights([...lamps, sky], { ...view, y });
    expect(lights).toHaveLength(8);
    expect(missed).toBe(0);
    expect(lights.at(-1)).toBe(sky);
    return lights.map((l) => lamps.indexOf(l as (typeof lamps)[number]));
  };
  expect(at(0)).toEqual([0, 1, 2, 3, 4, 5, 6, -1]);
  expect(at(7000)).toContain(10);
  expect(at(7000)).toContain(11);
  expect(at(7000)).not.toContain(0);
});

test("too many on the screen at once: the first given stay, and it says so", () => {
  const lamps = Array.from({ length: 11 }, (_, i) => lamp(50 * i));
  const { lights, missed } = pickLights(lamps, view);
  expect(lights).toEqual(lamps.slice(0, 8));
  expect(missed).toBe(3);
});

test("one that is out makes room, one fixed to the screen stays", () => {
  const out = lamp(100, { strength: 0, intensity: 0 });
  const fixed = lamp(90_000);
  const lamps = Array.from({ length: 7 }, (_, i) => lamp(50 * i));
  const { lights, missed } = pickLights([out, ...lamps, fixed], view, (l) => l === fixed);
  expect(lights).toEqual([...lamps, fixed]);
  expect(missed).toBe(0);
});
