import { describe, expect, it } from "vitest";
import { filledIn, fills, holdBack, innerCuts } from "./css-inner.ts";
import { footOf, landing, nightShadow } from "./css-renderer.ts";
import { resolveLight } from "./light.ts";

describe("innerCuts (roadmap 107.2)", () => {
  const view = { scrollX: 0, scrollY: 0, width: 1000, height: 800 };
  const tools = {
    landing,
    gain: 2,
    footOf,
    nightShadow,
    isLamp: () => true,
    boxPath: () => "",
    sigmas: 2,
    most: 48,
  };
  const lamp = resolveLight({ type: "point", x: 500, y: 300, height: 200 });
  const button = { cx: 300, cy: 300, halfW: 40, halfH: 20, z: 18, receiverZ: 8, opacity: 1 };
  const on = [200, 200, 400, 400] as const;
  const cut = (box: typeof button, face?: typeof on, lights = [lamp]) =>
    innerCuts(tools, [{ box, on: face }], lights, view, { x: 0, y: 0 }).cuts;

  it("is a button's shadow without the button, on its card only", () => {
    const [c] = cut(button, on);
    // Away from the lamp, to the left; the button itself is where it stands.
    expect(c?.x).toBeLessThan(260);
    expect((c?.x ?? 0) + (c?.less?.x ?? 0)).toBeCloseTo(260);
    expect((c?.y ?? 0) + (c?.less?.y ?? 0)).toBeCloseTo(280);
    expect(c?.less).toMatchObject({ w: 80, h: 40, blur: 0 });
    expect(c?.clip).toEqual([200, 200, 400, 400]);
  });
  it("is a hole without the light that falls in, on its wall by the lamp", () => {
    const [c] = cut({ ...button, z: -2, receiverZ: 8 });
    expect(c).toMatchObject({ x: 260, y: 280, w: 80, h: 40, blur: 0 });
    expect(c?.less?.x).toBeLessThan(0);
    expect(c?.less?.blur).toBeGreaterThan(0);
  });
  it("is nothing for a card on the page, and a share where two lamps shine", () => {
    expect(cut({ ...button, receiverZ: 0 })).toEqual([]);
    expect(cut(button, on, [lamp, { ...lamp }])[0]?.share).toBeCloseTo(0.5);
  });
  it("leaves the button beside it alone, where its shadow would cross that", () => {
    const beside = (gap: number) =>
      innerCuts(
        tools,
        [
          { box: button, on, face: true },
          { box: { ...button, cx: 300 - 80 - gap }, on, face: true },
        ],
        [lamp],
        view,
        { x: 0, y: 0 },
      ).faces.map((f) => f.x);
    expect(beside(3)).toEqual([177]);
    expect(beside(60)).toEqual([]);
  });
  it("lets as much light on a face as its words bear (roadmap 112.2)", () => {
    const card = { box: { ...button, cx: 490, z: 8, receiverZ: 0 }, cap: 0.1 };
    const of = (casters: Parameters<typeof holdBack>[1], added: number, haze = 0) =>
      holdBack(
        tools,
        casters,
        [{ ...lamp, haze } as typeof lamp],
        view,
        { x: 0, y: 0, w: 1000, h: 800 },
        added,
      );
    // It is by the lamp: the light there is all that a night adds, but for a little.
    const [cut] = of([card], 0.25).cuts;
    expect(0.25 * (1 - (cut?.share ?? 0))).toBeGreaterThan(0.09);
    expect(0.25 * (1 - (cut?.share ?? 0))).toBeLessThan(0.13);
    // Less light than they bear, or words that bear any.
    expect(of([card], 0.08).cuts).toEqual([]);
    expect(of([{ ...card, cap: 1 }], 0.25).cuts).toEqual([]);
    // The air that is lit counts as well, by day on its own: 0.6 · haze by the lamp.
    expect(1 - (of([card], 0, 0.5).cuts[0]?.share ?? 0)).toBeCloseTo(0.1 / 0.3, 1);
    // What stands on it and bears more has more again.
    const top = { box: { ...button, cx: 490, z: 14, receiverZ: 14 }, cap: 0.2, up: card };
    const both = of([card, top], 0.25);
    expect(both.cuts).toHaveLength(1);
    const kept = 1 - (both.cuts[0]?.share ?? 0);
    const back = [...both.backs.values()][0]?.share ?? 0;
    expect(back + (1 - back) * kept).toBeCloseTo(2 * kept, 1);
  });
});

describe("fills (roadmap 111.1)", () => {
  const sum = (lights: readonly { strength: number }[]) =>
    lights.reduce((all, l) => all + l.strength / (1 - l.strength), 1);
  it("is what one light more takes off the shade of a cone", () => {
    const spot = resolveLight({ type: "spot", strength: 0.5 });
    const sun = resolveLight({ type: "directional", strength: 0.3 });
    const sky = resolveLight({ type: "ambient", strength: 0.2 });
    const others = [{ strength: 0.5 }, { strength: 0.3 }];
    // w / W before, w / (W + v) after.
    const [before, after] = [1 / sum(others), 1 / sum([...others, { strength: 0.4 }])];
    expect(1 - fills(0.4, [spot, sun, sky])).toBeCloseTo(after / before, 6);
    expect(fills(0, [spot])).toBe(0);
  });
  it("reaches as far round an element as its light", () => {
    const area = resolveLight({ type: "area", x: 300, y: 200, width: 100, depth: 60, radius: 200 });
    const [r] = filledIn([area], [resolveLight({ type: "spot", strength: 0.5 })], { x: 10, y: 20 });
    expect(r).toMatchObject({ x: 300 - 50 - 86 - 10, y: 200 - 30 - 86 - 20, w: 272, h: 232 });
    expect(filledIn([{ ...area, radius: 0 } as typeof area], [], { x: 0, y: 0 })).toEqual([]);
  });
});
