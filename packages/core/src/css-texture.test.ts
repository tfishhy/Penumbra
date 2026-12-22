import { describe, expect, it } from "vitest";
import { grain, leanLight, lightOn, metalFace } from "./css-texture.ts";
import { resolveLight } from "./light.ts";
import { TEXTURES } from "./texture-names.ts";

describe("textures without WebGPU", () => {
  const each = TEXTURES.map((name, kind) => [name, kind] as const);
  const spots = Array.from(
    { length: 1600 },
    (_, i) => [((i % 40) + 0.5) / 4, (Math.floor(i / 40) + 0.5) / 4] as const,
  );

  it.each(each)("%s is level on the whole, and nowhere steep", (_, kind) => {
    const all = spots.map(([x, y]) => grain(kind, x, y, 10));
    const mean = (k: 0 | 1) => all.reduce((a, n) => a + n[k], 0) / all.length;
    expect(Math.abs(mean(0))).toBeLessThan(0.03);
    expect(Math.abs(mean(1))).toBeLessThan(0.03);
    expect(Math.max(...all.map((n) => Math.hypot(...n)))).toBeLessThan(0.5);
    expect(Math.max(...all.map((n) => Math.hypot(...n)))).toBeGreaterThan(0.08);
  });

  it.each(each)("%s repeats without a seam", (_, kind) => {
    for (const [x, y] of spots.slice(0, 200)) {
      const [a, b] = [grain(kind, x, y, 10), grain(kind, x + 10, y - 10, 10)];
      expect(a[0]).toBeCloseTo(b[0], 6);
      expect(a[1]).toBeCloseTo(b[1], 6);
    }
  });

  it("is lit by the strongest light with a direction, from where the element is", () => {
    const sun = resolveLight({ type: "directional", angle: 90, elevation: 30, strength: 0.4 });
    const sky = resolveLight({ type: "ambient", strength: 0.9 });
    const [x = 0, y = 0, z = 0] = lightOn([sky, sun], null) ?? [];
    expect([x, y]).toEqual([expect.closeTo(-Math.cos(Math.PI / 6)), expect.closeTo(0)]); // from the left
    expect(z).toBeCloseTo(0.5);
    const lamp = resolveLight({ type: "point", x: 300, y: 0, height: 100, strength: 0.7 });
    expect(lightOn([sun, lamp], { cx: 0, cy: 0 })?.[0]).toBeGreaterThan(0.9); // from the right
    expect(lightOn([sky], null)).toBeNull();
    // A slope to the light is brighter, one away from it darker; level, neither.
    expect(leanLight([-0.3, 0], [x, y, z])).toBeGreaterThan(0.1);
    expect(leanLight([0.3, 0], [x, y, z])).toBeLessThan(-0.1);
    expect(leanLight([0, 0], [x, y, z])).toBeCloseTo(0);
  });
});

describe("a metal's face", () => {
  const angle = (css: string) => Number(/\((-?\d+)deg/.exec(css)?.[1]);
  const alphas = (css: string) => [...css.matchAll(/\/ ([\d.]+)\)/g)].map((m) => Number(m[1]));
  it("runs away from the light, on a square along it", () => {
    // From the top left: down to the right.
    expect(angle(metalFace([-0.5, -0.5, 0.7, 1], {}))).toBe(135);
    expect(angle(metalFace([0, -0.7, 0.7, 1], {}))).toBe(180);
    // On a wide plate it runs more nearly down: as far across is less of it.
    expect(angle(metalFace([-0.5, -0.5, 0.7, 1], { halfW: 4, halfH: 1 }))).toBeGreaterThan(160);
  });
  it("is light, then dark, and level under a light straight above", () => {
    const [light = 0, , , dark = 0] = alphas(metalFace([-0.6, -0.6, 0.5, 1], {}));
    expect(light).toBeGreaterThan(0.05);
    expect(dark).toBeGreaterThan(0.04);
    expect(Math.max(...alphas(metalFace([0, 0, 1, 1], {})))).toBe(0);
  });
});
