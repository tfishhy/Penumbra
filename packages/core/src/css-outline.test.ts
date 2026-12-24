import { expect, it } from "vitest";
import { cutLayers } from "./css-layers.ts";
import { ownScale, shadowsOf } from "./css-outline.ts";
import { resolveLight } from "./light.ts";

const PATH = '<path d="M0 0H9V9Z"/>';
const layer = { dx: 6, dy: -8, sigma: 4, alpha: 0.4, rgb: "0 0 0" };

it("draws each light's shadow of a shape, as far as it falls, and nothing on the shape", () => {
  const sky = { dx: 0, dy: 0, sigma: 2, alpha: 0.2, rgb: "10 20 30" };
  const svg = shadowsOf("x", PATH, [layer, sky], 100, 50);
  expect(svg).toContain('<g transform="translate(6 -8)">');
  expect(svg).toContain('flood-color="rgb(10 20 30)" flood-opacity="0.2"');
  expect(svg).toContain('x="-20" y="-20" width="140" height="90"'); // 3 × 4 + 8
  // The shape itself is black in the mask of them all.
  expect(svg).toContain(`fill="#fff"/>${PATH}</mask>`);
  expect(svg).toMatch(/<g mask="url\(#x\)">.*<\/g>$/);
});

it("makes a lamp's shadow larger about the middle of the shape", () => {
  const svg = shadowsOf("x", PATH, [{ ...layer, scale: 1.1 }], 100, 50);
  expect(svg).toContain("translate(1 -10.5) scale(1.1)"); // 6 − 5, −8 − 2.5
});

it("draws a spotlight's shadow only where that shines", () => {
  const cone = resolveLight({ type: "spot", x: 0, y: 0, target: { x: 9, y: 9 } });
  const seen = { href: "data:x", x: -5, y: -6, w: 70, h: 80 };
  const svg = shadowsOf("x", PATH, [{ ...layer, cone }], 100, 50, () => seen);
  expect(svg).toContain('<image href="data:x" x="-5" y="-6" width="70" height="80"');
  expect(svg).toContain('<g mask="url(#x-c0)">');
  // Without its picture (still being drawn) it has none, and not one all round.
  expect(shadowsOf("x", PATH, [{ ...layer, cone }], 100, 50, () => null)).toBe("");
});

it("takes the place of any lamp from the renderer: the cursor, a tube, a bar", () => {
  const at = { cx: 300, cy: 100 };
  const lamps = {
    footOf: () => ({ lx: 200, ly: 100, height: 120, size: 12 }),
    dark: (_: unknown, day: number) => day / 2,
    inCone: () => 1,
    full: (l: { strength: number }, reach: number) => l.strength * reach,
  };
  const cursor = resolveLight({ type: "cursor", strength: 0.4, radius: 0 });
  // 20 px up of 120: 100 px beside it, a shadow 10 px high things throw is 10 px long.
  expect(cutLayers(10, [cursor], at, lamps, 20)).toEqual([
    { dx: 10, dy: 0, sigma: 1.2, alpha: 0.2, rgb: expect.any(String), scale: 1.1 },
  ]);
  expect(cutLayers(10, [cursor], at, lamps, 120)).toEqual([]); // as high as the lamp
});

it("lays the picture of a cone right on a shape that is drawn larger, or turned", () => {
  const cone = resolveLight({ type: "spot", x: 0, y: 0, target: { x: 9, y: 9 } });
  const seen = { href: "data:x", x: -5, y: -6, w: 70, h: 80 };
  const svg = shadowsOf("x", PATH, [{ ...layer, cone }], 100, 50, () => seen, Math.PI / 2, 2);
  expect(svg).toContain('transform="translate(50 25) scale(0.5) rotate(-90) translate(-50 -25)"');
  expect(ownScale({ transform: "matrix(0, 2, -2, 0, 0, 0)", scale: "1.5" })).toBe(3);
  expect(ownScale({ transform: "none", scale: "none" })).toBe(1);
});
