import { expect, it } from "vitest";
import { cutFilter, roundLayer } from "./css-cut.ts";
import { cutLayers } from "./css-layers.ts";
import { resolveLight } from "./light.ts";

const at = { cx: 300, cy: 100 };

it("moves the shade as the light throws it, deeper further", () => {
  const sun = resolveLight({ type: "directional", angle: 90, elevation: 45, strength: 0.4 });
  const [a] = cutLayers(4, [sun], at);
  const [b] = cutLayers(8, [sun], at);
  expect(a).toMatchObject({ dx: 4, dy: 0, alpha: 0.4 });
  expect(b?.dx).toBe(8);
  // A lamp on the right throws it to the left, and none out of its reach.
  const lamp = resolveLight({ type: "point", x: 500, y: 100, height: 200, radius: 400 });
  expect(cutLayers(6, [lamp], at)[0]?.dx).toBe(-6);
  expect(cutLayers(6, [lamp], { cx: -100, cy: 100 })).toEqual([]);
  expect(cutLayers(6, [resolveLight({ type: "cursor" })], at)).toEqual([]);
});

it("keeps each shade inside of the shape, over what is drawn there", () => {
  const sky = resolveLight({ type: "ambient", strength: 0.3 });
  const text = cutFilter("f", [...cutLayers(5, [sky], at), ...cutLayers(5, [sky], at)]);
  expect(text.match(/operator="out"/g)).toHaveLength(2);
  expect(text.match(/operator="in"/g)).toHaveLength(2);
  expect(text).toContain(
    '<feMergeNode in="SourceGraphic"/><feMergeNode in="s0"/><feMergeNode in="s1"/>',
  );
});

it("lights a round edge from the light's side, and level ground not at all", () => {
  const edge = roundLayer(10, [180, 30], 1);
  expect(edge).toContain('azimuth="180" elevation="30"');
  expect(edge).toContain('surfaceScale="9"');
  expect(roundLayer(10, [180, 30], -1)).toContain('surfaceScale="-9"');
  // Lit as level ground is, sin 30° = 0.5: 0.6 · 0.5 − 0.3 = 0.
  expect(edge).toContain("0.6 0 0 0 -0.3");
  expect(edge).toContain("-0.7 0 0 0 0.35");
  expect(cutFilter("f", [], edge)).toContain('<feMergeNode in="up"/><feMergeNode in="down"/>');
});
