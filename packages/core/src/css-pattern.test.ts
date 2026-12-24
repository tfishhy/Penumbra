import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  besideCone,
  cropTo,
  levelsOf,
  markLeaving,
  openAt,
  REPEAT,
  sheetCss,
  sheetOf,
  turnedPath,
} from "./css-pattern.ts";
import type { LampBox } from "./css-renderer.ts";
import { type LightInput, resolveLight, shadowStep } from "./light.ts";
import { holeOf } from "./pack-extras.ts";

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

describe("what stands on the page, by height (roadmap 109.2)", () => {
  const box = (cx: number, z: number, receiverZ = 0, more: object = {}) => ({
    ...{ cx, cy: 100, halfW: 50, halfH: 40, z, receiverZ, opacity: 1, radius: 8 },
    ...more,
  });
  const area = { x: 0, y: 0, w: 1000, h: 800 };
  const path = (b: { x: number; y: number; w: number; h: number; radii: readonly number[] }) =>
    `[${b.x} ${b.y} ${b.w} ${b.h} ${b.radii[0]}]`;
  it("is a level for each height, the lowest first, with what casts on it", () => {
    const [low, high, on] = [box(100, 10), box(300, 24), box(100, 16, 10, { halfW: 20 })];
    const { page, levels } = levelsOf([high, on, low], [], area, path);
    expect(levels.map((l) => [l.z, l.path])).toEqual([
      [10, "[50 60 100 80 8]"],
      [16, "[80 60 40 80 8]"],
      [24, "[250 60 100 80 8]"],
    ]);
    // (What stands on a card has the page under it, too: roadmap 111.2.)
    expect(page).toEqual([{ ...on, on: low, receiverZ: 0 }, high, low]);
    expect(levels[0]?.casts).toEqual([on]);
    expect(levels[1]?.casts).toEqual([]);
  });
  it("keeps a header that stays out of the sheets, over all of them", () => {
    const header = box(500, 24, 0, { stays: true, bar: 0 });
    const { page, levels, bars } = levelsOf([box(100, 10), header], [], area, path);
    expect(page).toHaveLength(1);
    expect(levels.map((l) => l.z)).toEqual([10]);
    expect(bars).toEqual([header]);
  });
  it("marks a button whose shadow leaves its card, and the card, not one in its middle", () => {
    const card = box(300, 10, 0, { halfW: 150, halfH: 100 });
    const by = (cy: number) => ({ ...box(300, 22, 10, { halfW: 30, halfH: 15 }), cy });
    const lamp = resolveLight({ type: "point", x: 300, y: -100, height: 260, radius: 0 });
    const foot = () => ({ lx: 300, ly: -100, height: 260, size: 10 });
    for (const [cy, past] of [
      [184, true],
      [100, false],
    ] as const) {
      const all = [card, by(cy), box(700, 10)] as LampBox[];
      markLeaving(all, [lamp], foot);
      expect(all.map((b) => !!b.leaves)).toEqual([past, past, false]);
    }
  });
  it("cuts it where its list does, leaves out what is hardly higher, and covers it last", () => {
    const inList = box(100, 10, 0, { clip: [70, 0, 900, 900] });
    const menu = { x: 60, y: 60, w: 30, h: 30 };
    const { levels } = levelsOf(
      [inList, box(500, 12, 10), box(700, 9, 0, { turn: Math.PI / 2 })],
      [menu],
      area,
      path,
    );
    expect(levels.map((l) => [l.z, l.path])).toEqual([
      // (One that is turned has an outline of its own.)
      [9, expect.stringMatching(/^M[\d.]+ [\d.]+L/)],
      [10, "[70 60 80 80 0]"],
      [0, "[60 60 30 30 0]"],
    ]);
  });
  it("cuts what CSS cuts as that does, in a box of its own", () => {
    const { levels } = levelsOf(
      [box(100, 10, 0, { cut: "clip-path:circle(50%)" })],
      [],
      area,
      path,
    );
    expect(levels).toHaveLength(1);
    expect(levels[0]?.path).toBe("");
    expect(levels[0]?.cuts?.[0]?.css).toContain("clip-path:circle(50%);background:#fff");
  });
  it("makes one of some that are alike on a page of many heights", () => {
    const boxes = Array.from({ length: 20 }, (_, i) => box(100, 5 + 2 * i));
    expect(levelsOf(boxes, [], area, path).levels.length).toBeLessThanOrEqual(5);
  });
  it("has a sheet that is nearer to what is higher: moved less far, and sharper", () => {
    const sun = resolveLight({
      type: "directional",
      elevation: 45,
      angle: 180,
      softness: 0.1,
      pattern: { shape: "blinds", distance: 100 },
    });
    const [page, card] = [sheetOf(sun, view), sheetOf(sun, view, 30)];
    expect(card?.at[5]).toBeCloseTo(0.7 * (page?.at[5] ?? 0));
    expect(card?.blur).toBeCloseTo(7);
    // (No sharper than 0.6 of what it is on the page, as in goboAt.)
    expect(sheetOf(sun, view, 80)?.blur).toBeCloseTo(6);
  });
});

describe("cropTo (roadmap 110.1)", () => {
  const area = { x: 100, y: 200, w: 1000, h: 800 };
  const picture = (x: number, y: number) =>
    `url("data:image/png;base64,AA==") ${x}px ${y}px / 600px 500px no-repeat`;

  it("keeps of the layers what a cone's picture covers, and moves that to its corner", () => {
    expect(cropTo(picture(50.5, 60), area)).toEqual({
      ...{ x: 51, y: 60, w: 599, h: 500 },
      image: picture(-0.5, 0),
    });
    // Out over the edges of the layers it is cut there.
    expect(cropTo(picture(-200, 700), area)).toMatchObject({ x: 0, y: 700, w: 400, h: 100 });
  });

  it("has nothing for a cone that isn't on the screen, or isn't drawn yet", () => {
    expect(cropTo(picture(1200, 60), area)).toBeUndefined();
    expect(cropTo("linear-gradient(transparent, transparent)", area)).toBeUndefined();
  });
});

describe("besideCone (roadmap 110.1)", () => {
  it("is what the page beside a spotlight misses: its share of all the light", () => {
    const at = { x: 0, y: 0, target: { x: 9, y: 9 } };
    const spot = resolveLight({ type: "spot", ...at, strength: 0.5 });
    const sun = resolveLight({ type: "directional", strength: 0.5 });
    const sky = resolveLight({ type: "ambient", strength: 0.3 });
    expect(besideCone(spot, [spot, sky])).toBeCloseTo(0.5);
    expect(besideCone(spot, [spot, sun])).toBeCloseTo(1 / 3);
  });
});

it("cuts a sheet to a box that is turned, round corners and all", () => {
  const box = { cx: 200, cy: 100, halfW: 60, halfH: 20, z: 10, receiverZ: 0, opacity: 1 };
  const path = turnedPath({ ...box, radius: 5, turn: Math.PI / 2 }, { x: 0, y: 0 });
  // Its top left corner is at the top right now: 20 to the right, 55 up.
  expect(path).toMatch(/^M220 45L220 155A5 5 0 0 1 215 160L/);
});

describe("leaves (roadmap 112.4)", () => {
  // The shader's own source: both have to say the same, or its leaves are elsewhere.
  const gobo = readFileSync(new URL("./shaders/gobo.wgsl", import.meta.url), "utf8");
  const code = readFileSync(new URL("./css-pattern.ts", import.meta.url), "utf8");
  it("have the shader's hash: the same seed, tile and factors, and no sine in it", () => {
    const of = (text: string, what: RegExp) => Number(text.match(what)?.[1]);
    expect(of(gobo, /GOBO_SEED = (\d+)u/)).toBe(of(code, /\bSEED = (\d+)/));
    expect(of(gobo, /GOBO_TILE = (\d+)/)).toBe(REPEAT.leaves);
    expect(of(gobo, /GOBO_BOUGHS = (\d+)/)).toBe(of(code, /\bBOUGHS = (\d+)/));
    const factors = /0x[0-9a-f]{8}/g;
    expect(gobo.match(factors)).toEqual(code.match(factors));
    expect(gobo.match(/fn goboHash[^}]*}/)?.[0]).not.toContain("sin(");
  });
  it("let as much light through on average as the shader takes for them", () => {
    let sum = 0;
    const n = 64;
    for (let i = 0; i < n * n; i++)
      sum += openAt("leaves", (i % n) / 4, Math.floor(i / n) / 4, 0.1);
    expect(sum / (n * n)).toBeCloseTo(Number(gobo.match(/LEAF_MEAN = ([\d.]+)/)?.[1]), 1);
  });
});

describe("holes of an outline, and how much is open (roadmap 112.6)", () => {
  const hole = holeOf({ outline: "M0 0H10V10H0Z", open: 0.5 });
  const open = (x: number, y: number, f = 0.01) => openAt("outline", x, y, f, 0, hole);
  it("let light through in the middle of each cell", () => {
    expect([open(0.5, 0.5), open(3.5, -1.5), open(0.7, 0.3)]).toEqual([1, 1, 1]);
    expect([open(0.1, 0.5), open(0.5, 0.9), open(0, 0)]).toEqual([0, 0, 0]);
    expect(open(0.25, 0.5)).toBeCloseTo(0.5);
    // Blurred past seeing, as much as is open: a quarter.
    expect(open(0, 0, 0.6)).toBeCloseTo(0.25);
  });
  it("opens blinds and windows by as much as is said", () => {
    const mean = (shape: "blinds" | "window", share: number) => {
      let sum = 0;
      for (let i = 0; i < 1600; i++)
        sum += openAt(shape, (i % 40) / 40, Math.floor(i / 40) / 40, 0.01, share);
      return sum / 1600;
    };
    expect(mean("blinds", 0.2)).toBeCloseTo(0.2, 1);
    expect(mean("window", 0.4)).toBeCloseTo(0.4, 1);
    // All open is no pattern: no line where two cells meet. And a slit is never all there in a blur.
    for (let i = 0; i <= 20; i++)
      for (const shape of ["blinds", "window"] as const)
        expect(openAt(shape, i / 20, i / 20, 0.1, 1)).toBeCloseTo(1);
    const all = holeOf({ outline: "M0 0H10V10H0Z", open: 1 });
    expect(openAt("outline", 0, 0.5, 0.05, 0, all)).toBeCloseTo(1);
    expect(openAt("blinds", 0, 0.5, 0.1, 0.02)).toBeCloseTo(0.1);
  });
});
