import { describe, expect, it } from "vitest";
import { grain, leanLight, lightOn, metalFace, sheenOf } from "./css-texture.ts";
import { resolveLight } from "./light.ts";
import { MATERIALS } from "./material.ts";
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

describe("a lamp's sheen without WebGPU (roadmap 94.1)", () => {
  const box = { cx: 300, cy: 200, halfW: 100, halfH: 50 };
  const lamp = (over = {}) =>
    resolveLight({ type: "point", x: 420, y: 200, height: 160, strength: 0.8, ...over } as never);
  const plastic = { of: MATERIALS.plastic };
  const alphas = (image = "") => [...image.matchAll(/\/ ([\d.]+)\)/g)].map((m) => Number(m[1]));

  it("lies under the lamp and fades from there", () => {
    const [image = ""] = sheenOf(plastic, box, 16, [lamp({ radius: 900 })]);
    expect(image).toContain("at 220px 50px"); // in the box's own px
    const a = alphas(image);
    expect(a[0]).toBeGreaterThan(0.05);
    expect(a).toEqual([...a].sort((x, y) => y - x));
    expect(a.at(-1)).toBeLessThan(0.005);
  });

  it("is as strong as the shader's: (n·h)^shininess of its sheen", () => {
    const light = lamp({ radius: 0 });
    const [image = ""] = sheenOf(plastic, box, 16, [light]);
    const reach = Number(/gradient\((\d+)px/.exec(image)?.[1]);
    const [x, z] = [0.3 * reach, 160 - 16]; // the third stop
    const l = Math.hypot(x, z);
    const h = (z / l + 1) / Math.hypot(x / l, z / l + 1);
    const { sheen, shininess } = MATERIALS.plastic;
    const intensity = (light as { intensity: number }).intensity;
    expect(alphas(image)[2]).toBeCloseTo(sheen * intensity * h ** shininess, 2);
  });

  it("is not drawn for a dull surface, a lamp far off or below, a sun or the cursor", () => {
    const none = (light: Parameters<typeof lamp>[0], z = 16) =>
      expect(sheenOf(plastic, box, z, [lamp(light)])).toEqual([]);
    none({ x: 5000, radius: 600 });
    none({}, 200);
    none({ type: "cursor" });
    none({ type: "directional", angle: 90, elevation: 40 });
    expect(sheenOf({ of: { ...MATERIALS.plastic, sheen: 0 } }, box, 16, [lamp()])).toEqual([]);
  });

  it("is as long as a tube, in three pieces that meet, each in its own part of the box", () => {
    const tube = (x1: number, y1: number, x2: number, y2: number) =>
      sheenOf(plastic, box, 16, [
        lamp({
          type: "tube",
          x1,
          y1,
          x2,
          y2,
          height: 100,
          radius: 600,
          x: undefined,
          y: undefined,
        }),
      ]);
    const level = tube(250, 200, 350, 200);
    expect(level.map((i) => i.slice(0, 6))).toEqual(["radial", "linear", "radial"]);
    const where = (images: string[]) =>
      images.map((i) => / (\S+ \S+ \/ \S+ \S+) no-repeat$/.exec(i)?.[1]);
    expect(where(level)).toEqual([
      "0px 0 / 50px 100%",
      "50px 0 / 100px 100%",
      "150px 0 / 50px 100%",
    ]);
    // Upright and longer than the box: the same all over it.
    expect(where(tube(300, 0, 300, 900))).toEqual(["0 0px / 100% 100px"]);
    // At a slant, its nearest point.
    expect(tube(100, 0, 300, 200)[0]).toContain("at 100px 50px");
    expect(tube(100, 0, 300, 200)).toHaveLength(1);
  });

  it("is spread along brushed metal, and in the metal's colour", () => {
    const [image = ""] = sheenOf({ of: MATERIALS.brushed, colour: "rgb(200 100 0)" }, box, 16, [
      lamp({ color: "#fff" }),
    ]);
    const [, w, h] = /gradient\((\d+)px (\d+)px/.exec(image) ?? [];
    expect(Number(w)).toBeGreaterThan(Number(h) * 1.5);
    const [, r, g, b] = /rgb\((\d+) (\d+) (\d+)/.exec(image) ?? [];
    expect(Number(r)).toBeGreaterThan(Number(g));
    expect(Number(g)).toBeGreaterThan(Number(b));
  });
});

it("a sheen in a moving colour is painted in that (roadmap 96.2)", () => {
  const lamp = {
    ...resolveLight({ type: "point", x: 0, y: 0, height: 200, radius: 500 }),
    live: { shade: (a: number) => `live(${a})` },
  };
  const [sheen = ""] = sheenOf({ of: MATERIALS.gloss }, { cx: 0, cy: 0, halfW: 50, halfH: 50 }, 8, [
    lamp,
  ]);
  expect(sheen).toMatch(/^radial-gradient\(.*live\(0\.\d+\) 0%/);
  expect(sheen).not.toContain("rgb(");
});
