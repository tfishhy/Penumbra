import { describe, expect, it } from "vitest";
import { openAt, REPEAT, sheetCss, sheetOf } from "./css-pattern.ts";
import { type LightInput, resolveLight, shadowStep } from "./light.ts";

const SHAPES = ["window", "blinds", "leaves", "water"] as const;
const view = { left: 0, top: 0, width: 1000, height: 800 };
const at = (light: object) => sheetOf(resolveLight(light as LightInput), view);
/** A point of the sheet on the page. */
const lay = (m: readonly number[] | undefined, x: number, y: number) => {
  const [a = 0, b = 0, c = 0, d = 0, e = 0, f = 0] = m ?? [];
  return [a * x + c * y + e, b * x + d * y + f] as const;
};

describe("a pattern's tile", () => {
  it.each(SHAPES)("of %s repeats without a seam, and lets some light by", (shape) => {
    const n = REPEAT[shape];
    let [least, most] = [1, 0];
    for (let i = 0; i < 400; i++) {
      const [x, y] = [((i % 20) / 20) * n, (Math.floor(i / 20) / 20) * n];
      const open = openAt(shape, x, y, 0.1);
      expect(openAt(shape, x + n, y - n, 0.1)).toBeCloseTo(open, 6);
      least = Math.min(least, open);
      most = Math.max(most, open);
    }
    expect(least).toBeGreaterThanOrEqual(0);
    expect(most).toBeLessThanOrEqual(1);
    expect(most - least).toBeGreaterThan(0.3);
  });
  it("is its average once blurred past seeing", () => {
    expect(openAt("blinds", 0, 0.5, 0.9)).toBeCloseTo(0.44);
    expect(openAt("blinds", 0, 0, 0.9)).toBeCloseTo(0.44);
  });
});

describe("a pattern's sheet", () => {
  const pattern = { shape: "blinds", distance: 100 };
  it("is moved along a sun's shadows by its height", () => {
    const sun = { type: "directional", angle: 120, elevation: 35, pattern };
    const light = resolveLight(sun as LightInput);
    if (light.type !== "directional") throw new Error();
    const [x, y] = shadowStep(light);
    const [px, py] = lay(at(sun)?.at, 0, 0);
    expect(px).toBeCloseTo(100 * x);
    expect(py).toBeCloseTo(100 * y);
  });
  it("is enlarged about the point under a lamp, as the engine projects it", () => {
    const lamp = { type: "point", x: 300, y: 200, height: 400, size: 80, pattern };
    const sheet = at(lamp);
    // q = p + (l − p) · d / h (goboAt), turned round.
    const [px, py] = lay(sheet?.at, 50, 70);
    expect(px + (300 - px) / 4).toBeCloseTo(50);
    expect(py + (200 - py) / 4).toBeCloseTo(70);
    expect(sheet?.blur).toBeCloseTo(20);
    expect(at({ ...lamp, height: 90 })).toBeNull(); // over the lamp
  });
  it("is enlarged one way by a bar along the screen", () => {
    const [a, , , d] = at({ type: "edge", side: "left", height: 200, pattern })?.at ?? [];
    expect(a).toBeCloseTo(2);
    expect(d).toBeCloseTo(1);
  });
  it("covers the area, a whole number of tiles from its own start", () => {
    const m = at({ type: "directional", angle: 100, pattern: { ...pattern, angle: 30 } })?.at;
    if (!m) throw new Error();
    const area = { x: 500, y: 2000, w: 900, h: 700 };
    const css = sheetCss(m, 28, 64, area);
    const [, w = 0, h = 0] = (/width:([\d.]+)px;height:([\d.]+)px/.exec(css) ?? []).map(Number);
    const [, left = 0, top = 0] = (/translate\((-?[\d.]+)px,(-?[\d.]+)px/.exec(css) ?? []).map(
      Number,
    );
    expect(Math.abs(top % 28)).toBeCloseTo(0);
    expect(Math.abs(left % 64)).toBeCloseTo(0);
    const [a, b, c, d, e, f] = m;
    for (const [x, y] of [
      [500, 2000],
      [1400, 2000],
      [500, 2700],
      [1400, 2700],
    ] as const) {
      // Back on the sheet: inside of what is drawn.
      const det = a * d - b * c;
      const [u, v] = [
        (d * (x - e) - c * (y - f)) / det - left,
        (a * (y - f) - b * (x - e)) / det - top,
      ];
      expect(Math.min(u, v)).toBeGreaterThanOrEqual(-0.1);
      expect(u).toBeLessThanOrEqual(w + 0.1);
      expect(v).toBeLessThanOrEqual(h + 0.1);
    }
  });
});
