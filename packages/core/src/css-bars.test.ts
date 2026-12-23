import { describe, expect, it } from "vitest";
import { bandsOf, sheetPath } from "./css-bars.ts";
import { boxPath } from "./css-renderer.ts";

const square = [0, 0, 0, 0];
const sheet = (bars: Parameters<typeof sheetPath>[0]) => sheetPath(bars, 800, 600, boxPath);

describe("sheetPath", () => {
  it("covers the screen and what is past it, with a window where each bar is", () => {
    // 96 px past a screen of 800 × 600 on every side.
    expect(sheet([])).toBe('path(evenodd, "M0 0h992v792h-992z")');
    const path = sheet([{ x: 0, y: 0, w: 800, h: 60, radii: square }]);
    expect(path).toContain("M96 96h800v60h-800v-60z");
    expect(path.match(/M/g)).toHaveLength(2);
  });
  it("cuts a window out once where two bars lie over each other", () => {
    const header = { x: 0, y: 0, w: 800, h: 60, radii: square };
    // A menu that hangs from it: only what is below it is left.
    const path = sheet([header, { x: 100, y: 40, w: 200, h: 100, radii: square }]);
    expect(path).toContain("M196 156h200v80h-200v-80z");
    expect(path.match(/M/g)).toHaveLength(3);
    // One inside of it is there already.
    expect(sheet([header, { x: 10, y: 10, w: 50, h: 20, radii: square }])).toBe(sheet([header]));
  });
});

describe("boxPath", () => {
  it("rounds each corner by itself", () => {
    expect(boxPath({ x: 0, y: 0, w: 100, h: 80, radii: [40, 0, 40, 0] })).toBe(
      "M40 0h60v40a40 40 0 0 1 -40 40h-60v-40a40 40 0 0 1 40 -40z",
    );
  });
  it("makes corners that don't fit smaller alike", () => {
    expect(boxPath({ x: 0, y: 0, w: 100, h: 40, radii: [99, 99, 99, 99] })).toContain("M20 0h60");
  });
});

describe("bandsOf", () => {
  const header = [0, 1000, 400, 1060] as const;
  const tabs = [0, 1700, 400, 1760] as const;
  it("has one for the bars at the top and one for those at the bottom", () => {
    expect(bandsOf([tabs, header], [])).toEqual([
      [0, 904, 400, 1156],
      [0, 1604, 400, 1856],
    ]);
    // A button just over the lower one is in its band.
    expect(bandsOf([header, tabs, [320, 1600, 380, 1660]], [])).toHaveLength(2);
    // On a low screen the two are near: one, or they could meet.
    expect(bandsOf([header, [0, 1400, 400, 1460]], [])).toHaveLength(1);
  });
  it("lets a band stay until its bar comes near the edge", () => {
    const [band] = bandsOf([header], []);
    if (!band) throw new Error("no band");
    const at = (y: number) => bandsOf([[0, y, 400, y + 60]], [band])[0];
    expect(at(1060)).toBe(band);
    expect(at(1080)).toEqual([0, 984, 400, 1236]);
  });
});
