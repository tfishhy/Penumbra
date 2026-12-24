import { describe, expect, it } from "vitest";
import { lightOf, roomFloor, roomLayer } from "./css-room.ts";
import { resolveLight } from "./light.ts";

/** A colour at an alpha over what is there, screened: 1 − (1 − a·c)(1 − b). */
const screen = (under: number[], layer: string) => {
  const [r = 0, g = 0, b = 0, a = 0] = (layer.match(/[\d.]+/g) ?? []).map(Number);
  return [r, g, b].map((c, i) => 1 - (1 - (a * c) / 255) * (1 - (under[i] ?? 0)));
};
const tools = {
  gain: 2,
  sky: 1.2,
  page: [0.95, 0.93, 0.91],
  paintLayers: (l: readonly string[]) => (l.length ? ` background-image: ${l.join(", ")};` : ""),
  fixedPart: (_: string, __: unknown, of: string) => `FIXED${of}`,
};
const lamp = (color: string, intensity = 1) =>
  resolveLight({ type: "point", x: 0, y: 0, height: 100, color, intensity });

describe("a night in the lamps' colour (roadmap 107.7)", () => {
  it("adds up as the shader's room does: 1 − n(1 − f) · Π e^(−G·E·c)", () => {
    const colours = [
      [1, 0.8, 0.5],
      [0.3, 0.5, 1],
    ];
    const e = [0.4, 0.7];
    const floor = [0.12, 0.12, 0.12];
    const layers = colours.map((c, i) => lightOf(c.map((v) => 1 - Math.exp(-2 * (e[i] ?? 0) * v))));
    const room = layers.reduce(screen, floor);
    room.forEach((v, k) => {
      const sum = colours.reduce((all, c, i) => all + (e[i] ?? 0) * (c[k] ?? 0), 0);
      expect(v).toBeCloseTo(1 - 0.88 * Math.exp(-2 * sum), 2);
    });
  });
  it("is lit by what the lamps' light leaves on the walls, in its colour (roadmap 112.5)", () => {
    const [r = 0, g = 0, b = 0] = roomFloor(tools, [lamp("#ff8000")], 1);
    expect(r).toBeGreaterThan(g);
    expect(r).toBeGreaterThan(b);
    expect(g).toBeLessThan(0.12);
    // As in the shader (litBounce): a brighter lamp gives more, and one that hangs high.
    const lit = (l: object) =>
      roomFloor(tools, [resolveLight({ type: "point", x: 0, y: 0, color: "#fff", ...l })], 1)[1];
    const [one = 0, bright = 0, high = 0] = [
      lit({ height: 200, intensity: 1 }),
      lit({ height: 200, intensity: 2 }),
      lit({ height: 500, intensity: 1 }),
    ];
    expect(bright).toBeGreaterThan(one + 0.02);
    expect(high).toBeGreaterThan(one + 0.01);
    expect(roomFloor(tools, [lamp("#ff8000")], 0)).toEqual([1, 1, 1]);
    // A sky fills it, in its own colour.
    const sky = resolveLight({ type: "ambient", strength: 0.5, color: "#8080ff" });
    const [red = 0, , blue = 0] = roomFloor(tools, [sky], 1);
    expect(blue).toBeGreaterThan(red);
    expect(red).toBeGreaterThan(0.3);
  });
  it("is one layer that is multiplied, and what goes with the screen a part of it", () => {
    const shape = {
      color: [1, 0.8, 0.5],
      intensity: 1,
      warmth: 0,
      make: (paint: (e: number) => string) => `radial-gradient(${paint(1)}, ${paint(0)})`,
    } as never;
    const rule = (fixed: never[]) =>
      roomLayer(tools, [lamp("#fc8")], 1, { page: [shape], fixed }, {} as never, " MASK");
    expect(rule([])).toContain("mix-blend-mode: multiply;");
    expect(rule([])).toContain("background-blend-mode: screen; MASK }");
    expect(rule([])).not.toContain("FIXED");
    expect(rule([shape])).toMatch(/FIXED.*mix-blend-mode: screen;/);
  });
});
