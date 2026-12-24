import { describe, expect, it } from "vitest";
import type { LampBox } from "./css-renderer.ts";
import { passes, shaftsOf, shareOf } from "./css-shafts.ts";

const area = { x: 0, y: 0, w: 960, h: 720 };
const card = (more: Partial<LampBox> = {}): LampBox => ({
  ...{ cx: 480, cy: 300, halfW: 90, halfH: 42, z: 40, receiverZ: 0, opacity: 1 },
  ...more,
});
const at = (s: ReturnType<typeof shaftsOf>, x: number, y: number) =>
  s?.clear[Math.floor((y / area.h) * s.rows) * s.cols + Math.floor((x / area.w) * s.cols)] ?? 1;

/** As the shader does it: many steps from (x, y) to the lamp. */
function march(x: number, y: number, lx: number, ly: number, b: LampBox) {
  const len = Math.hypot(lx - x, ly - y);
  const k = Math.min(len, 700) / len;
  let [clear, all] = [0, 0];
  for (let i = 0; i < 2000; i++) {
    const t = (i + 0.5) / 2000;
    const w = Math.exp(-2 * t);
    const [px, py] = [x + (lx - x) * k * t - b.cx, y + (ly - y) * k * t - b.cy];
    const hit = Math.abs(px) < b.halfW && Math.abs(py) < b.halfH;
    clear += w * (1 - (hit ? Math.min(b.z / 40, 1) * b.opacity : 0));
    all += w;
  }
  return clear / all;
}

describe("shafts in haze (roadmap 110.3)", () => {
  it("leave the share of the way to the lamp that is clear, as the shader's march finds", () => {
    const s = shaftsOf(480, 40, [card()], area);
    for (const [x, y] of [
      [480, 390],
      [520, 600],
      [380, 500],
    ] as const) {
      // (At the middle of the picture's own point there.)
      const [cx, cy] = [(Math.floor(x / 12) + 0.5) * 12, (Math.floor(y / 12) + 0.5) * 12];
      expect(at(s, x, y)).toBeCloseTo(march(cx, cy, 480, 40, card()), 2);
      expect(at(s, x, y)).toBeLessThan(0.9);
    }
  });

  it("are behind the box only, and fainter for what is lower or lets light by", () => {
    const s = shaftsOf(480, 40, [card()], area);
    expect(at(s, 480, 150)).toBe(1); // between them
    expect(at(s, 100, 400)).toBe(1); // beside it
    expect(at(s, 480, 300)).toBe(1); // on its top
    const behind = (b: LampBox) => 1 - at(shaftsOf(480, 40, [b], area), 480, 390);
    expect(behind(card({ z: 10 }))).toBeCloseTo(behind(card()) / 4, 5);
    expect(behind(card({ opacity: 0.5 }))).toBeCloseTo(behind(card()) / 2, 5);
  });

  it("turn with a box that is turned", () => {
    const upright = shaftsOf(480, 40, [card({ halfW: 42, halfH: 90 })], area);
    const turned = shaftsOf(480, 40, [card({ turn: Math.PI / 2 })], area);
    expect(at(turned, 480, 500)).toBeCloseTo(at(upright, 480, 500), 5);
  });

  it("cost nothing where nothing stands", () => {
    expect(shaftsOf(480, 40, [], area)).toBeNull();
    expect(shaftsOf(480, 40, [card({ z: 0 })], area)).toBeNull();
    expect(shaftsOf(480, 40, [card({ cy: 9000 })], area)).toBeNull();
  });

  it("weigh all of the way as one, and find where a box is on it", () => {
    expect(shareOf(0, 1)).toBeCloseTo(1);
    expect(shareOf(0, 0.5)).toBeGreaterThan(shareOf(0.5, 1));
    expect(passes(0, 100, 0, -200, 50, 20)).toEqual([0.4, 0.6]);
    expect(passes(60, 100, 0, -200, 50, 20)).toBeNull();
  });
});
